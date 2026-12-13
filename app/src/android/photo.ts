// Pictures on a phone: a photo taken with the camera or one picked from the gallery, through Android's own camera app
// and photo picker (@capacitor/camera; neither needs a permission), and big photos made smaller before they're kept. A
// phone photo is often 3–8 MB; at 1600 px on its long side it's a few hundred KB, plenty for a portrait or a mini, and it
// travels quickly to the GM and to paired devices. Used by PicturePick.vue and saveImage (data/edit.ts).
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera'

/** The long side of a picture kept from a phone. */
export const PHOTO_MAX = 1600

/** A photo from the camera or the gallery, already at most PHOTO_MAX; null when the user closed it without one. */
export async function getPhoto(from: 'camera' | 'gallery'): Promise<Blob | null> {
  try {
    const p = await Camera.getPhoto({
      source: from === 'camera' ? CameraSource.Camera : CameraSource.Photos,
      resultType: CameraResultType.Uri, quality: 85, width: PHOTO_MAX, height: PHOTO_MAX, correctOrientation: true, saveToGallery: false,
    })
    if (!p.webPath) return null
    const blob = await (await fetch(p.webPath)).blob()
    // a Blob, not a File: the picture is then named after the entry (saveImage's hint), not "image_1734…"
    return blob.type.startsWith('image/') ? blob : new Blob([blob], { type: p.format === 'png' ? 'image/png' : 'image/jpeg' })
  } catch (e) {
    if (/cancel/i.test(String((e as Error)?.message ?? e))) return null
    throw e
  }
}

/** A picture at most PHOTO_MAX on its long side (a JPEG, PNG or WebP); the same one when it's small enough already, or
 * when the smaller one wouldn't weigh less. */
export async function shrinkPhoto<T extends Blob>(file: T): Promise<T | Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file
  const bmp = await createImageBitmap(file).catch(() => null)
  if (!bmp) return file
  const long = Math.max(bmp.width, bmp.height)
  if (long <= PHOTO_MAX) { bmp.close(); return file }
  const k = PHOTO_MAX / long, c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  const out = await new Promise<Blob | null>(r => c.toBlob(r, type, 0.85))
  if (!out || out.size >= file.size) return file
  return file instanceof File ? new File([out], file.name, { type }) : out
}
