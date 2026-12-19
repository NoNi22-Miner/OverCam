import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { type ComponentRef, forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import ViewShot from 'react-native-view-shot';
import { buildOrderedJobAssets, type OrderedJobAsset } from '../lib/jobLogic';
import type { LangCode, OverCamJob, StampConfig } from '../lib/types';
import { StampOverlay } from './StampOverlay';

export type StampBatchRendererHandle = {
  renderJobStamps: (input: {
    job: OverCamJob;
    ptName: string;
    logoBase64?: string | null;
    stampLang: LangCode;
    stampConfig: StampConfig;
  }) => Promise<{ startUri: string; finishUri: string; itemUris: Record<string, string>; orderedUris: string[] }>;
};

type ActiveRenderTask = {
  job: OverCamJob;
  asset: OrderedJobAsset;
  ptName: string;
  logoBase64?: string | null;
  stampLang: LangCode;
  stampConfig: StampConfig;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Offscreen high-resolution stamp baker: renders each photo in strict 01 -> 02 -> N order
 * with the final Timemark overlay burned into the JPEG, resizes/compresses cleanly for fast
 * WhatsApp & Owner Google Drive upload, and writes sequential filenames to documentDirectory.
 */
export const StampBatchRenderer = forwardRef<StampBatchRendererHandle>((_, ref) => {
  const shotRef = useRef<ComponentRef<typeof ViewShot>>(null);
  const [task, setTask] = useState<ActiveRenderTask | null>(null);
  const imageLoadedResolve = useRef<(() => void) | null>(null);

  useImperativeHandle(ref, () => ({
    async renderJobStamps({ job, ptName, logoBase64, stampLang, stampConfig }) {
      const ordered = buildOrderedJobAssets(job);
      let startUri = job.startPhoto.rawUri;
      let finishUri = job.finishPhoto?.rawUri ?? '';
      const itemUris: Record<string, string> = {};
      const orderedUris: string[] = [];

      const baseDir = FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
      if (Platform.OS === 'web' || !baseDir) {
        for (const asset of ordered) {
          orderedUris.push(asset.photo.rawUri);
          if (asset.role === 'start') startUri = asset.photo.rawUri;
          else if (asset.role === 'finish') finishUri = asset.photo.rawUri;
          else if (asset.role === 'item' && asset.item) itemUris[asset.item.id] = asset.photo.rawUri;
        }
        return { startUri, finishUri, itemUris, orderedUris };
      }

      const dir = `${baseDir}overcam/${job.id}/`;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });

      for (const asset of ordered) {
        const loadedPromise = new Promise<void>((resolve) => {
          imageLoadedResolve.current = resolve;
          setTimeout(resolve, 600);
        });
        setTask({ job, asset, ptName, logoBase64, stampLang, stampConfig });
        await loadedPromise;
        await sleep(80);

        let finalUri = asset.photo.rawUri;
        try {
          const captured = await shotRef.current?.capture?.();
          if (captured) {
            const resized = await ImageManipulator.manipulateAsync(
              captured,
              [{ resize: { width: 1200 } }],
              { compress: 0.84, format: ImageManipulator.SaveFormat.JPEG },
            );
            const dest = `${dir}${asset.fileName}`;
            await FileSystem.copyAsync({ from: resized.uri, to: dest });
            finalUri = dest;
          }
        } catch {
          // Fallback to raw URI copied with sequential filename if view capture unavailable (e.g. web)
          const dest = `${dir}${asset.fileName}`;
          await FileSystem.copyAsync({ from: asset.photo.rawUri, to: dest }).catch(() => {});
          finalUri = dest;
        }

        orderedUris.push(finalUri);
        if (asset.role === 'start') startUri = finalUri;
        else if (asset.role === 'finish') finishUri = finalUri;
        else if (asset.role === 'item' && asset.item) itemUris[asset.item.id] = finalUri;
      }

      setTask(null);
      return { startUri, finishUri, itemUris, orderedUris };
    },
  }));

  if (!task) return null;

  const { job, asset, ptName, logoBase64, stampLang, stampConfig } = task;
  const isTop = stampConfig.position === 'top';

  return (
    <View pointerEvents="none" style={styles.offscreen}>
      <ViewShot ref={shotRef} options={{ format: 'jpg', quality: 0.92 }} style={styles.canvas}>
        <Image
          source={{ uri: asset.photo.rawUri }}
          style={styles.photo}
          resizeMode="cover"
          onLoadEnd={() => {
            imageLoadedResolve.current?.();
            imageLoadedResolve.current = null;
          }}
        />
        <View style={[styles.overlayWrap, isTop ? styles.overlayTop : styles.overlayBottom]}>
          <StampOverlay
            ptName={ptName}
            logoBase64={logoBase64}
            stampLang={stampLang}
            stampConfig={stampConfig}
            kind={asset.role}
            jobType={job.jobType}
            itemAction={asset.item?.action}
            customerName={job.customerName}
            containerNumber={job.containerNumber}
            truckPlate={job.truckPlate}
            locationCode={asset.item?.fromLocationCode ?? job.locationCode}
            toLocationCode={asset.item?.toLocationCode}
            capturedAt={asset.photo.capturedAt}
            actorName={job.actorName}
            jobRef={asset.role === 'item' ? `${job.jobRef}-#${asset.index - 1}` : job.jobRef}
            photoCode={asset.photoCode}
            note={job.note}
            itemName={asset.item?.productName}
            gradeName={asset.item?.gradeName}
            qty={asset.item?.qty}
            unit={asset.item?.unit}
          />
        </View>
      </ViewShot>
    </View>
  );
});

StampBatchRenderer.displayName = 'StampBatchRenderer';

const styles = StyleSheet.create({
  offscreen: {
    position: 'absolute',
    left: -9999,
    top: 0,
    width: 600,
    height: 800,
    opacity: 0.01,
  },
  canvas: {
    width: 600,
    height: 800,
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  overlayWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
  },
  overlayBottom: {
    bottom: 16,
  },
  overlayTop: {
    top: 16,
  },
});
