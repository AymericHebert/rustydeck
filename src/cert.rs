//! The certificate for `https`.
//!
//! The iPad has to trust an authority, so rustydeck makes one that can only vouch for this PC's own `.local` name.
//! Its private key is thrown away at once: nobody, rustydeck included, can use it to sign anything else later.

use std::path::Path;
use std::sync::Arc;

use rcgen::{
    BasicConstraints, CertificateParams, CidrSubnet, DistinguishedName, DnType, ExtendedKeyUsagePurpose, GeneralSubtree, IsCa, Issuer,
    KeyPair, KeyUsagePurpose, NameConstraints,
};
use rustls::pki_types::{CertificateDer, PrivateKeyDer, pem::PemObject};
use serde::{Deserialize, Serialize};
use time::{Duration, OffsetDateTime};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

/// Apple refuses server certificates that last longer than 825 days.
const DAYS: i64 = 800;
const RENEW_BEFORE: i64 = 30;

#[derive(Serialize, Deserialize)]
pub struct Certificate {
    pub name: String,
    expires: i64,
    authority: String,
    server: String,
    key: String,
}

impl Certificate {
    /// Loads the saved certificate, or makes a new one if there is none, the PC was renamed or it is about to expire.
    pub fn load_or_create(file: &Path, name: &str) -> Result<Certificate> {
        if let Ok(text) = std::fs::read(file)
            && let Ok(saved) = serde_json::from_slice::<Certificate>(&text)
            && saved.name == name
            && saved.expires > (OffsetDateTime::now_utc() + Duration::days(RENEW_BEFORE)).unix_timestamp()
        {
            return Ok(saved);
        }
        let new = Certificate::create(name)?;
        std::fs::write(file, serde_json::to_vec_pretty(&new)?)?;
        log::info!("made a new certificate for {name}");
        Ok(new)
    }

    fn create(name: &str) -> Result<Certificate> {
        let start = OffsetDateTime::now_utc() - Duration::days(1);
        let end = start + Duration::days(DAYS);

        let mut authority = CertificateParams::default();
        authority.distinguished_name = common_name(&format!("rustydeck on {}", name.trim_end_matches(".local")));
        authority.not_before = start;
        authority.not_after = end;
        authority.is_ca = IsCa::Ca(BasicConstraints::Constrained(0));
        authority.key_usages = vec![KeyUsagePurpose::KeyCertSign, KeyUsagePurpose::CrlSign];
        authority.name_constraints = Some(NameConstraints {
            permitted_subtrees: vec![GeneralSubtree::DnsName(name.into())],
            excluded_subtrees: vec![
                GeneralSubtree::IpAddress(CidrSubnet::V4([0; 4], [0; 4])),
                GeneralSubtree::IpAddress(CidrSubnet::V6([0; 16], [0; 16])),
            ],
        });
        let authority_key = KeyPair::generate()?;
        let authority_cert = authority.self_signed(&authority_key)?;
        let issuer = Issuer::new(authority, authority_key);

        let mut server = CertificateParams::new(vec![name.to_string()])?;
        server.distinguished_name = common_name(name);
        server.not_before = start;
        server.not_after = end;
        server.key_usages = vec![KeyUsagePurpose::DigitalSignature];
        server.extended_key_usages = vec![ExtendedKeyUsagePurpose::ServerAuth];
        server.use_authority_key_identifier_extension = true;
        let key = KeyPair::generate()?;
        let server_cert = server.signed_by(&key, &issuer)?;

        Ok(Certificate {
            name: name.into(),
            expires: end.unix_timestamp(),
            authority: authority_cert.pem(),
            server: server_cert.pem(),
            key: key.serialize_pem(),
        })
    }

    /// When it was made, in seconds since 1970. An iPad that was last here before that needs the new one.
    pub fn made(&self) -> u64 {
        (self.expires - Duration::days(DAYS - 1).whole_seconds()).try_into().unwrap_or(0)
    }

    /// What the iPad installs.
    pub fn authority_der(&self) -> Result<Vec<u8>> {
        Ok(CertificateDer::from_pem_slice(self.authority.as_bytes())?.to_vec())
    }

    pub fn server_config(&self) -> Result<Arc<rustls::ServerConfig>> {
        let chain = vec![CertificateDer::from_pem_slice(self.server.as_bytes())?];
        let key = PrivateKeyDer::from_pem_slice(self.key.as_bytes())?;
        let mut config = rustls::ServerConfig::builder_with_provider(crypto())
            .with_safe_default_protocol_versions()?
            .with_no_client_auth()
            .with_single_cert(chain, key)?;
        // WebSockets need HTTP/1.1 here
        config.alpn_protocols = vec![b"http/1.1".to_vec()];
        Ok(Arc::new(config))
    }
}

fn crypto() -> Arc<rustls::crypto::CryptoProvider> {
    Arc::new(rustls::crypto::aws_lc_rs::default_provider())
}

fn common_name(name: &str) -> DistinguishedName {
    let mut dn = DistinguishedName::new();
    dn.push(DnType::CommonName, name);
    dn
}

#[cfg(test)]
mod tests {
    use super::*;
    use rustls::RootCertStore;
    use rustls::client::WebPkiServerVerifier;
    use rustls::client::danger::ServerCertVerifier;
    use rustls::pki_types::{ServerName, UnixTime};

    fn accepts(cert: &Certificate, name: &str) -> bool {
        let mut roots = RootCertStore::empty();
        roots.add(CertificateDer::from(cert.authority_der().unwrap())).unwrap();
        let verifier = WebPkiServerVerifier::builder_with_provider(Arc::new(roots), crypto()).build().unwrap();
        let server = CertificateDer::from_pem_slice(cert.server.as_bytes()).unwrap();
        verifier.verify_server_cert(&server, &[], &ServerName::try_from(name.to_string()).unwrap(), &[], UnixTime::now()).is_ok()
    }

    #[test]
    fn vouches_for_this_pc_only() {
        let cert = Certificate::create("gaming-pc.local").unwrap();
        assert!(accepts(&cert, "gaming-pc.local"));
        assert!(!accepts(&cert, "other-pc.local"));
        cert.server_config().unwrap();
        assert!(OffsetDateTime::now_utc().unix_timestamp().abs_diff(cert.made() as i64) < 60);
    }

    #[test]
    fn is_kept_until_the_pc_is_renamed() {
        let dir = std::env::temp_dir().join(format!("rustydeck-cert-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("certificate.json");
        let first = Certificate::load_or_create(&file, "a.local").unwrap();
        assert_eq!(Certificate::load_or_create(&file, "a.local").unwrap().server, first.server);
        assert_ne!(Certificate::load_or_create(&file, "b.local").unwrap().server, first.server);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
