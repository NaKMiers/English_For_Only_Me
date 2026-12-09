/**
 * Browser-side prep for a square thumbnail: crop the middle square, shrink it
 * and re-encode it (WebP, JPEG where WebP is missing) until it is small. A
 * phone photo of 8 MB ends up around 30-80 KB, always under the limit, and
 * well below the 1 MB a Server Action body may carry. Client code: needs
 * `createImageBitmap` and a canvas.
 */

/** The result never goes over this (the Server Action body limit is 1 MB). */
export const THUMBNAIL_MAX_BYTES = 700 * 1024
/** The tile shows at most ~256 css px, so 512 covers a 2x screen. */
export const THUMBNAIL_START_SIDE = 512
export const THUMBNAIL_MIN_SIDE = 128

const QUALITIES = [0.86, 0.72, 0.58, 0.45]

/** The centred square of a width x height picture, and the side to draw it at. */
export function squareCrop(width: number, height: number, maxSide: number) {
  const side = Math.min(width, height)

  return {
    outSide: Math.max(1, Math.min(side, maxSide)),
    side,
    sx: Math.floor((width - side) / 2),
    sy: Math.floor((height - side) / 2),
  }
}

/** Sides to try, biggest first: 512, 384, 288, ... down to the minimum. */
export function sideSteps(startSide: number, minSide = THUMBNAIL_MIN_SIDE) {
  const steps: number[] = []

  for (let side = startSide; side >= minSide; side = Math.floor(side * 0.75))
    steps.push(side)

  return steps.length > 0 ? steps : [startSide]
}

/**
 * The first encoding that fits: the biggest side first, the best quality
 * first. `encode` returns null when the browser cannot encode. Returns null
 * when nothing fits (the caller reports it).
 */
export async function fitUnderLimit(
  encode: (side: number, quality: number) => Promise<Blob | null>,
  startSide: number,
  maxBytes: number
) {
  for (const side of sideSteps(startSide))
    for (const quality of QUALITIES) {
      const blob = await encode(side, quality)

      if (blob && blob.size <= maxBytes) return blob
    }

  return null
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, type, quality)
  )
}

/** `photo.large.PNG` -> `photo.large` + the new extension. */
export function renamedFor(file: File, extension: string) {
  const base = file.name.replace(/\.[^./\\]+$/, '') || 'thumbnail'

  return `${base}.${extension}`
}

/**
 * Crop + shrink + compress a picked image into a square under the limit.
 * Throws when the file cannot be read as a picture or cannot be made small.
 */
export async function prepareThumbnail(file: File): Promise<File> {
  // 'from-image' honours the EXIF orientation of phone photos.
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  })

  try {
    const crop = squareCrop(bitmap.width, bitmap.height, THUMBNAIL_START_SIDE)
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')

    if (!context) throw new Error('Canvas is not available.')

    let type = 'image/webp'
    const encode = async (side: number, quality: number) => {
      const outSide = Math.min(side, crop.outSide)

      canvas.width = outSide
      canvas.height = outSide
      // WebP keeps transparency; JPEG has no alpha, so it gets a white ground.
      context.clearRect(0, 0, outSide, outSide)
      if (type === 'image/jpeg') {
        context.fillStyle = '#fff'
        context.fillRect(0, 0, outSide, outSide)
      }
      context.imageSmoothingQuality = 'high'
      context.drawImage(
        bitmap,
        crop.sx,
        crop.sy,
        crop.side,
        crop.side,
        0,
        0,
        outSide,
        outSide
      )

      let blob = await toBlob(canvas, type, quality)

      // A browser without WebP encoding hands back PNG: use JPEG from here on.
      if (blob && blob.type !== type) {
        type = 'image/jpeg'
        blob = await toBlob(canvas, type, quality)
      }

      return blob
    }
    const blob = await fitUnderLimit(encode, crop.outSide, THUMBNAIL_MAX_BYTES)

    if (!blob) throw new Error('The image could not be made small enough.')

    return new File(
      [blob],
      renamedFor(file, blob.type === 'image/webp' ? 'webp' : 'jpg'),
      {
        type: blob.type,
      }
    )
  } finally {
    bitmap.close()
  }
}
