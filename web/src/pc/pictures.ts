// Makes the owner's pictures small enough before they go to the PC. Drawing them anew also leaves out where they were taken.

const read = (file: Blob) =>
  new Promise<HTMLImageElement>((done, fail) => {
    const image = new Image()
    const url = URL.createObjectURL(file)
    image.onload = () => (URL.revokeObjectURL(url), done(image))
    image.onerror = () => (URL.revokeObjectURL(url), fail(new Error('This picture could not be opened.')))
    image.src = url
  })

/** `most` is the longest side, in pixels. */
export async function shrink(file: Blob, most: number): Promise<Blob> {
  const image = await read(file)
  const scale = Math.min(1, most / Math.max(image.naturalWidth, image.naturalHeight))
  const [width, height] = [image.naturalWidth, image.naturalHeight].map((v) => Math.max(1, Math.round(v * scale))) as [number, number]
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const draw = canvas.getContext('2d', { willReadFrequently: true })!
  draw.imageSmoothingQuality = 'high'
  draw.drawImage(image, 0, 0, width, height)
  const pixels = draw.getImageData(0, 0, width, height).data
  let clear = false
  for (let i = 3; i < pixels.length && !clear; i += 4) clear = pixels[i]! < 250
  const made = await new Promise<Blob | null>((done) => (clear ? canvas.toBlob(done, 'image/png') : canvas.toBlob(done, 'image/jpeg', 0.86)))
  if (!made) throw new Error('This picture could not be opened.')
  return made
}

/** Sharp on a tile of any size, and behind the whole deck of a large iPad. */
export const forTile = 640
export const forWallpaper = 2732
