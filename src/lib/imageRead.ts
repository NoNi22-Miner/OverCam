import { Camera } from 'expo-camera';
import * as DocumentPicker from 'expo-document-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { extractTextFromImage, isSupported as ocrSupported } from 'expo-text-extractor';
import { Platform } from 'react-native';

export type PickedOverCamPhoto = {
  rawUri: string;
  capturedAt: string;
  name: string;
  barcodes: string[];
  textBlocks: string[];
};

/**
 * Picks a PNG / JPG / WebP photo from phone or computer storage, normalizes resolution on native,
 * and checks for barcodes/OCR text so OverCam supports storage uploads on Web & Mobile.
 */
export async function pickImageFromStorage(opts: { scanInfo?: boolean } = {}): Promise<PickedOverCamPhoto | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['image/png', 'image/jpeg', 'image/webp', 'image/*'],
    copyToCacheDirectory: true,
  });
  if (res.canceled || !res.assets?.[0]) return null;

  const asset = res.assets[0];
  let workUri = asset.uri;

  if (Platform.OS !== 'web') {
    try {
      const resized = await ImageManipulator.manipulateAsync(
        asset.uri,
        [{ resize: { width: 1400 } }],
        { compress: 0.86, format: ImageManipulator.SaveFormat.JPEG },
      );
      if (resized?.uri) workUri = resized.uri;
    } catch {
      // Keep picked file URI cleanly
    }
  }

  let barcodes: string[] = [];
  let textBlocks: string[] = [];
  if (opts.scanInfo) {
    try {
      const scanned = await Camera.scanFromURLAsync(workUri);
      barcodes = [...new Set(scanned.map((s) => s.data?.trim()).filter((v): v is string => Boolean(v)))];
    } catch {
      barcodes = [];
    }
    if (ocrSupported && Platform.OS !== 'web') {
      try {
        const lines = await extractTextFromImage(workUri);
        textBlocks = (lines ?? []).map((s) => s.trim()).filter(Boolean);
      } catch {
        textBlocks = [];
      }
    }
  }

  return {
    rawUri: workUri,
    capturedAt: new Date().toISOString(),
    name: asset.name || 'photo.png',
    barcodes,
    textBlocks,
  };
}
