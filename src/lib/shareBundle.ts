import * as Clipboard from 'expo-clipboard';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { Linking, Alert, Platform, Share as NativeShare } from 'react-native';
import RNShare, { Social } from 'react-native-share';
import {
  buildJobTimelineCaption,
  buildOrderedJobAssets,
  buildPendingAnnouncementCaption,
  chunkPhotoBatch,
} from './jobLogic';
import type { LangCode, OverCamJob, SocialTarget } from './types';

export async function savePhotosToGallery(uris: string[]): Promise<void> {
  if (Platform.OS === 'web' || uris.length === 0) return;
  try {
    const perm = await MediaLibrary.requestPermissionsAsync();
    if (!perm.granted) return;
    for (const uri of uris) {
      await MediaLibrary.saveToLibraryAsync(uri).catch(() => {});
    }
  } catch {
    // Gallery backup is best-effort; local app storage still keeps every file.
  }
}

function mapSocialTarget(
  target: SocialTarget,
): Social.Whatsapp | Social.Whatsappbusiness | Social.Telegram | null {
  if (target === 'whatsapp') return Social.Whatsapp;
  if (target === 'whatsapp_business') return Social.Whatsappbusiness;
  if (target === 'telegram') return Social.Telegram;
  return null;
}

/**
 * Shares an ordered job photo bundle (01_BEGIN -> 02_ITEM1.. -> N_FINISH) + timeline caption
 * directly to WhatsApp, WhatsApp Business, Telegram, or the system Share Sheet.
 *
 * Always copies the formatted text timeline to the clipboard first so if a WhatsApp version
 * clears captions on multi-photo shares, staff can Paste -> Send in 1 tap.
 * Automatically chunks giant truckloads (>30 photos) into sequential batches.
 */
export async function shareOrderedJobBundle(input: {
  job: OverCamJob;
  stampLang: LangCode;
  socialTarget: SocialTarget;
  onlineSynced: boolean;
}): Promise<{ batches: number; copiedCaption: string }> {
  const { job, stampLang, socialTarget, onlineSynced } = input;
  const caption = buildJobTimelineCaption(job, stampLang, onlineSynced);
  await Clipboard.setStringAsync(caption).catch(() => {});

  const orderedAssets = buildOrderedJobAssets(job);
  const uris = orderedAssets
    .map((a) => a.photo.stampedUri || a.photo.rawUri)
    .filter((u): u is string => Boolean(u));

  if (uris.length === 0) {
    await NativeShare.share({ message: caption });
    return { batches: 1, copiedCaption: caption };
  }

  const batches = chunkPhotoBatch(uris, 30);
  const social = mapSocialTarget(socialTarget);

  for (let b = 0; b < batches.length; b++) {
    const batchUris = batches[b];
    const partMessage =
      batches.length > 1
        ? `${caption}\n\n[Part ${b + 1} / ${batches.length}]`
        : caption;

    try {
      if (social && Platform.OS === 'android') {
        if (batchUris.length === 1) {
          await RNShare.shareSingle({
            social,
            url: batchUris[0],
            type: 'image/jpeg',
            message: partMessage,
          });
        } else {
          // On Android, RNShare.open with urls triggers ACTION_SEND_MULTIPLE keeping strict order.
          // Passing social on shareSingle only supports single url on some RNShare builds,
          // while open() with urls supports multi-photo directly to WhatsApp/Telegram.
          await RNShare.open({
            urls: batchUris,
            type: 'image/jpeg',
            message: partMessage,
            title: `${job.jobRef} · ${job.customerName}`,
            failOnCancel: false,
          });
        }
      } else {
        await RNShare.open({
          urls: batchUris,
          type: 'image/jpeg',
          message: partMessage,
          title: `${job.jobRef} · ${job.customerName}`,
          failOnCancel: false,
        });
      }
    } catch {
      // Fallback to expo-sharing for single file or native share sheet
      if (batchUris[0] && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(batchUris[0], { mimeType: 'image/jpeg', dialogTitle: `${job.jobRef} · ${job.customerName}` });
      } else {
        await NativeShare.share({ message: partMessage });
      }
    }

    if (b + 1 < batches.length) {
      await new Promise<void>((resolve) => {
        Alert.alert(
          `Batch ${b + 1} of ${batches.length} Sent`,
          `Tap Continue to send remaining photos (Part ${b + 2}/${batches.length}).`,
          [{ text: 'Continue', onPress: () => resolve() }],
          { cancelable: false },
        );
      });
    }
  }

  return { batches: batches.length, copiedCaption: caption };
}

export async function sharePendingAnnouncement(input: {
  job: OverCamJob;
  stampLang: LangCode;
  socialTarget: SocialTarget;
}): Promise<string> {
  const { job, stampLang, socialTarget } = input;
  const caption = buildPendingAnnouncementCaption(job, stampLang);
  await Clipboard.setStringAsync(caption).catch(() => {});

  const social = mapSocialTarget(socialTarget);
  try {
    if (social && Platform.OS === 'android') {
      await RNShare.shareSingle({
        social,
        message: caption,
      });
      return caption;
    }
  } catch {
    // Fall back to deep link or native share sheet below
  }

  try {
    if (socialTarget === 'whatsapp' || socialTarget === 'whatsapp_business') {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(caption)}`);
      return caption;
    }
    if (socialTarget === 'telegram') {
      await Linking.openURL(`https://t.me/share/url?text=${encodeURIComponent(caption)}`);
      return caption;
    }
  } catch {
    // Fall back to OS share sheet
  }

  await NativeShare.share({
    message: caption,
    title: `${job.journalCode || job.jobRef} · PENDING`,
  }).catch(() => {});
  return caption;
}

export async function shareTextReport(text: string, title = 'OverCam Daily Report'): Promise<void> {
  await Clipboard.setStringAsync(text).catch(() => {});
  await NativeShare.share({ message: text, title });
}
