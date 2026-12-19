import * as Clipboard from 'expo-clipboard';
import { Linking } from 'react-native';
import { buildJobTimelineCaption, buildOrderedJobAssets, buildPendingAnnouncementCaption } from './jobLogic';
import type { LangCode, OverCamJob, SocialTarget } from './types';

export async function savePhotosToGallery(uris: string[]): Promise<void> {
  if (typeof document === 'undefined' || uris.length === 0) return;
  // On Web browsers, offer non-blocking download only when explicitly initiated if needed;
  // avoid popup blocking by letting ordered bundle share handle downloads cleanly.
}

/**
 * Browser-safe Web implementation of shareOrderedJobBundle (avoids native react-native-share).
 * Copies timeline caption to clipboard, tries Web Share API (with files if supported),
 * and opens WhatsApp Web / Telegram Web when requested.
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
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;

  if (nav && typeof nav.share === 'function') {
    try {
      const files: File[] = [];
      for (const asset of orderedAssets) {
        const uri = asset.photo.stampedUri || asset.photo.rawUri;
        if (!uri) continue;
        const resp = await fetch(uri);
        const blob = await resp.blob();
        files.push(new File([blob], asset.fileName, { type: blob.type || 'image/jpeg' }));
      }
      const canFiles =
        files.length > 0 &&
        typeof nav.canShare === 'function' &&
        nav.canShare({ files });
      await nav.share(
        canFiles
          ? { title: `${job.jobRef} · ${job.customerName}`, text: caption, files }
          : { title: `${job.jobRef} · ${job.customerName}`, text: caption },
      );
      return { batches: 1, copiedCaption: caption };
    } catch {
      // User dismissed or browser blocked Web Share API; fall back to WhatsApp/Telegram web link
    }
  }

  const encoded = encodeURIComponent(caption);
  if (socialTarget === 'whatsapp' || socialTarget === 'whatsapp_business') {
    await Linking.openURL(`https://wa.me/?text=${encoded}`).catch(() => {});
  } else if (socialTarget === 'telegram') {
    await Linking.openURL(`https://t.me/share/url?text=${encoded}`).catch(() => {});
  }

  return { batches: 1, copiedCaption: caption };
}

export async function sharePendingAnnouncement(input: {
  job: OverCamJob;
  stampLang: LangCode;
  socialTarget: SocialTarget;
}): Promise<string> {
  const { job, stampLang, socialTarget } = input;
  const caption = buildPendingAnnouncementCaption(job, stampLang);
  await Clipboard.setStringAsync(caption).catch(() => {});
  const encoded = encodeURIComponent(caption);
  if (socialTarget === 'whatsapp' || socialTarget === 'whatsapp_business') {
    await Linking.openURL(`https://wa.me/?text=${encoded}`).catch(() => {});
  } else if (socialTarget === 'telegram') {
    await Linking.openURL(`https://t.me/share/url?text=${encoded}`).catch(() => {});
  } else if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    await navigator.share({ title: `${job.journalCode || job.jobRef} · PENDING`, text: caption }).catch(() => {});
  }
  return caption;
}

export async function shareTextReport(text: string, _title = 'OverCam Daily Report'): Promise<void> {
  await Clipboard.setStringAsync(text).catch(() => {});
  const encoded = encodeURIComponent(text);
  await Linking.openURL(`https://wa.me/?text=${encoded}`).catch(() => {});
}
