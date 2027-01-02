// Spotify gives Windows its covers with empty sides, and its name below. Here they are cut off again.

/** Where the cover is within Spotify's square, as a part of its size. */
const LEFT = 34 / 300
const SIZE = 233 / 300
/** How much the colours of an empty side may differ */
const FLAT = 24

/** The cover alone, or the whole picture if it has no empty sides. */
export async function unframed(picture: Blob): Promise<Blob> {
  const image = await createImageBitmap(picture)
  const { width, height } = image
  const canvas = new OffscreenCanvas(width, height)
  const draw = canvas.getContext('2d', { willReadFrequently: true })!
  draw.drawImage(image, 0, 0)
  const side = Math.floor(width * LEFT) - 2
  const isFlat = (x: number) => {
    const { data } = draw.getImageData(x, 0, side, height)
    return data.every((v, i) => Math.abs(v - data[i % 4]!) <= FLAT)
  }
  if (width !== height || side < 8 || !isFlat(0) || !isFlat(width - side)) return picture
  const size = Math.floor(width * SIZE)
  const cut = new OffscreenCanvas(size, size)
  cut.getContext('2d')!.drawImage(image, -Math.round(width * LEFT), -Math.round(height / 300))
  return cut.convertToBlob({ type: 'image/png' })
}
