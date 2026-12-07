// Ask Google Play services to download on-device ML Kit barcode & OCR models on install
// so Label OCR and Barcode scanning work offline from first use.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const NAME = 'com.google.mlkit.vision.DEPENDENCIES';
const VALUE = 'barcode_ui,ocr';

module.exports = function withMlkitOcrModel(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = { ...manifest.$, 'xmlns:tools': 'http://schemas.android.com/tools' };
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, NAME, VALUE);
    const item = (app['meta-data'] ?? []).find((m) => m.$['android:name'] === NAME);
    if (item) item.$['tools:replace'] = 'android:value';
    return cfg;
  });
};
