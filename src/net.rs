//! Addresses: which names and numbers this PC answers to, and who may connect.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

use if_addrs::{IfAddr, Interface};

/// The PC's name as the home network knows it, for example `gaming-pc.local`.
/// `None` if the name has characters that don't work in an address.
pub fn local_name() -> Option<String> {
    mdns_name(&gethostname::gethostname().to_string_lossy())
}

fn mdns_name(host: &str) -> Option<String> {
    let first = host.split('.').next()?.to_ascii_lowercase();
    let good = !first.is_empty()
        && first.len() <= 63
        && !first.starts_with('-')
        && !first.ends_with('-')
        && first.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    good.then(|| format!("{first}.local"))
}

pub fn interfaces() -> Vec<Interface> {
    if_addrs::get_if_addrs().unwrap_or_else(|e| {
        log::warn!("reading the network addresses: {e}");
        Vec::new()
    })
}

fn may_be_home(ip: Ipv4Addr) -> bool {
    ip.is_private() || ip.is_link_local()
}

/// Only this PC and its home network may connect.
pub fn is_local_peer(peer: IpAddr, interfaces: &[Interface]) -> bool {
    let peer = peer.to_canonical();
    if interfaces.iter().any(|i| i.ip() == peer) {
        return true;
    }
    match peer {
        IpAddr::V4(ip) => ip.is_loopback() || may_be_home(ip),
        // Home networks give devices public IPv6 addresses too, so those count only when they share a network with the PC.
        IpAddr::V6(ip) => {
            ip.is_loopback() || ip.is_unicast_link_local() || ip.is_unique_local() || interfaces.iter().any(|i| shares_network(ip, i))
        }
    }
}

fn shares_network(ip: Ipv6Addr, interface: &Interface) -> bool {
    let IfAddr::V6(own) = &interface.addr else { return false };
    // A /128 or an odd short prefix says nothing about neighbours. Home networks use /64.
    let same = |a: Ipv6Addr, b: Ipv6Addr| a.segments()[..4] == b.segments()[..4];
    !interface.is_loopback() && !interface.is_p2p && own.prefixlen >= 64 && same(own.ip, ip)
}

/// Checks the `Host` header. A website can point its own name at this PC, so only our own names and numbers pass.
pub fn is_own_host(host: &str, name: Option<&str>, interfaces: &[Interface]) -> bool {
    let Some(host) = without_port(host) else { return false };
    if let Ok(ip) = host.trim_start_matches('[').trim_end_matches(']').parse::<IpAddr>() {
        return ip.is_loopback() || interfaces.iter().any(|i| i.ip() == ip);
    }
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    host == "localhost" || name == Some(host.as_str())
}

fn without_port(host: &str) -> Option<&str> {
    let (name, port) = match host.rfind(':') {
        // the last colon of a bare [::1] is inside the brackets
        Some(i) if !host[i..].contains(']') => (&host[..i], Some(&host[i + 1..])),
        _ => (host, None),
    };
    let port_ok = port.is_none_or(|p| p.parse::<u16>().is_ok());
    (!name.is_empty() && port_ok).then_some(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use if_addrs::{IfOperStatus, Ifv4Addr, Ifv6Addr};

    fn v4(name: &str, ip: &str) -> Interface {
        let addr = Ifv4Addr { ip: ip.parse().unwrap(), netmask: Ipv4Addr::new(255, 255, 255, 0), prefixlen: 24, broadcast: None };
        interface(name, IfAddr::V4(addr))
    }

    fn v6(name: &str, ip: &str) -> Interface {
        let addr = Ifv6Addr { ip: ip.parse().unwrap(), netmask: Ipv6Addr::UNSPECIFIED, prefixlen: 64, broadcast: None };
        interface(name, IfAddr::V6(addr))
    }

    fn interface(name: &str, addr: IfAddr) -> Interface {
        Interface {
            name: name.into(),
            addr,
            index: None,
            oper_status: IfOperStatus::Up,
            is_p2p: false,
            mac_addr: None,
            #[cfg(windows)]
            adapter_name: String::new(),
        }
    }

    fn home() -> Vec<Interface> {
        vec![
            v4("vEthernet (WSL)", "172.20.0.1"),
            v4("Ethernet 2", "169.254.7.7"),
            v4("Ethernet", "192.168.1.20"),
            v6("Ethernet", "2a01:cb00:1:2::20"),
            v4("Office", "203.0.113.9"),
        ]
    }

    #[test]
    fn names() {
        assert_eq!(mdns_name("Gaming-PC").as_deref(), Some("gaming-pc.local"));
        assert_eq!(mdns_name("pc.home.lan").as_deref(), Some("pc.local"));
        assert_eq!(mdns_name("my_pc"), None);
        assert_eq!(mdns_name("bureau-é"), None);
        assert_eq!(mdns_name(""), None);
    }

    #[test]
    fn only_the_home_network_connects() {
        let ok = |ip: &str| is_local_peer(ip.parse().unwrap(), &home());
        for ip in [
            "127.0.0.1",
            "::1",
            "192.168.1.50",
            "::ffff:192.168.1.50",
            "169.254.3.4",
            "fe80::1",
            "fd00::5",
            "2a01:cb00:1:2::99",
            "203.0.113.9",
        ] {
            assert!(ok(ip), "{ip} should pass");
        }
        for ip in ["8.8.8.8", "203.0.113.10", "::ffff:8.8.8.8", "100.64.0.1", "2a01:cb00:1:3::99", "2606:4700::1111"] {
            assert!(!ok(ip), "{ip} should be refused");
        }
    }

    #[test]
    fn only_our_own_host_names() {
        let ok = |host: &str| is_own_host(host, Some("gaming-pc.local"), &home());
        for host in [
            "localhost:47800",
            "127.0.0.1:47800",
            "[::1]:47800",
            "[::1]",
            "192.168.1.20:47800",
            "Gaming-PC.local:47800",
            "gaming-pc.local.:47800",
        ] {
            assert!(ok(host), "{host} should pass");
        }
        for host in ["evil.example:47800", "gaming-pc.local.evil.example", "192.168.1.21:47800", "other.local", "", ":47800", "localhost:x"]
        {
            assert!(!ok(host), "{host} should be refused");
        }
    }
}
