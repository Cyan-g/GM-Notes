// Scanning a QR code with the phone's camera: Google's code scanner (ML Kit, through Google Play services), which shows
// its own full-screen camera view and needs no camera permission. The first time, Google Play may still have to download
// it. Used by ScanButton.vue (app/qrLink.ts reads what it found).
import { BarcodeFormat, BarcodeScanner } from '@capacitor-mlkit/barcode-scanning'

/** The text of the QR code scanned; null when the user closed the scanner. */
export async function scanQr(): Promise<string | null> {
  const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable()
  if (!available) {
    await BarcodeScanner.installGoogleBarcodeScannerModule().catch(() => undefined)
    throw new Error('Google Play is still getting the scanner ready. Try again in a minute, or type the code.')
  }
  try {
    const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.QrCode] })
    return barcodes[0]?.rawValue ?? null
  } catch (e) {
    if (/cancel/i.test(String((e as Error)?.message ?? e))) return null
    throw e
  }
}
