import type { LangCode } from './types';

export type Strings = {
  // Tabs
  tabCamera: string;
  tabPending: string;
  tabMissing: string;
  tabSettings: string;

  // Login & Device Gate
  loginTitle: string;
  loginSub: string;
  loginIdentifier: string;
  loginPassword: string;
  signIn: string;
  signOut: string;
  deviceBoundOther: string;
  deviceReplaceTitle: string;
  deviceReplaceBody: string;
  deviceReplaceBtn: string;
  deviceRevoked: string;
  roleNotAllowed: string;

  // Camera Sub-Panels
  subStart: string;
  subItem: string;
  subFinish: string;
  modePhoto: string;
  modeBarcode: string;
  modeOcr: string;
  beginMuat: string;
  finishMuat: string;
  beginBongkar: string;
  finishBongkar: string;
  actOUT: string;
  actTRANSFER: string;
  actIN: string;
  customerLabel: string;
  customerPlaceholder: string;
  plateLabel: string;
  platePlaceholder: string;
  containerLabel: string;
  containerPlaceholder: string;
  locationLabel: string;
  noteLabel: string;
  notePlaceholder: string;
  pickTruckToFinish: string;
  selectTruckFirst: string;
  snapBeginMuat: string;
  snapBeginBongkar: string;
  snapItemBtn: string;
  snapFinishFor: string;
  singleItemHint: string;
  pickItemBtn: string;
  gradeLabel: string;
  standardGrade: string;
  qtyLabel: string;
  noPendingForItem: string;
  cameraPermNeeded: string;
  grantCamera: string;

  // Pending & Daily Report
  pendingSection: string;
  finishedTodaySection: string;
  dailyMuat: string;
  dailyBongkar: string;
  dailyDone: string;
  shareDailyReport: string;
  sharePendingAnnouncement: string;
  adjustReview: string;
  finishPicBtn: string;
  overdueAlert: string;
  reminderTimer: string;
  noPendingJobs: string;
  noFinishedToday: string;
  queuedBanner: string;
  syncNow: string;

  // Job Detail / Adjust / Lock
  editableNotice: string;
  lockedNotice: string;
  orderedBatchTitle: string;
  retakePhoto: string;
  snapFinishNow: string;
  addAnotherItem: string;
  finishLockSend: string;
  finishLockQueue: string;
  reshareLocked: string;
  missingPreviewTitle: string;
  captionCopiedHint: string;
  deletePendingJob: string;
  reviseLockedBtn: string;
  revOwnerOverseeOnly: string;
  revReasonLabel: string;
  revReasonPlaceholder: string;
  revTargetLabel: string;
  revSubmitBtn: string;
  revHistoryTitle: string;
  revStockDeltaHint: string;
  revSuccessMsg: string;

  // Stamp & WhatsApp Labels (rendered in Team Stamp Language!)
  stampCustomer: string;
  stampContainer: string;
  stampItem: string;
  stampGrade: string;
  stampQty: string;
  stampLoc: string;
  stampNote: string;
  stampBy: string;
  stampDuration: string;
  waPendingTitle: string;
  waTimeStart: string;
  waNoItemsYet: string;
  waJournalCode: string;
  waItemsLoaded: string;
  waItemsUnloaded: string;
  waSynced: string;
  waQueued: string;
  waDailyTitle: string;

  // Missing Qty (stock_shortages)
  missingHeader: string;
  missingSub: string;
  noShortages: string;
  shortageOpen: string;
  shortageResolved: string;
  resolveDeductBtn: string;
  resolveCountedBtn: string;
  resolveCountedSupervisorOnly: string;

  // Settings
  deviceSlotSection: string;
  socialAppSection: string;
  defaultTimerSection: string;
  timemarkSection: string;
  ptNameLabel: string;
  ptNamePlaceholder: string;
  subtitleLabel: string;
  subtitlePlaceholder: string;
  stampPositionLabel: string;
  posBottom: string;
  posTop: string;
  saveTimemarkBtn: string;
  driveSection: string;
  driveConnected: string;
  driveDisconnected: string;
  driveConnectBtn: string;
  driveDisconnectBtn: string;
  driveOwnerOnly: string;
  uiLangSection: string;
  stampLangSection: string;
  onlineLabel: string;
  offlineLabel: string;
};

export const DICT: Record<LangCode, Strings> = {
  en: {
    tabCamera: 'Camera',
    tabPending: 'Pending',
    tabMissing: 'Missing',
    tabSettings: 'Settings',

    loginTitle: 'OverCam',
    loginSub: 'Sign in with your Stock Oversee account (Owner / Staff / Oversee).',
    loginIdentifier: 'UserID / Username / Email',
    loginPassword: 'Password',
    signIn: 'Sign in',
    signOut: 'Sign out',
    deviceBoundOther: 'This account already has an OverCam device registered. Ask the Team Leader to release it.',
    deviceReplaceTitle: 'Replace Owner OverCam Device?',
    deviceReplaceBody: 'Your Owner OverCam slot is bound to another phone. Replace it with this phone?',
    deviceReplaceBtn: 'Use This Phone',
    deviceRevoked: 'This OverCam device was signed out by the Team Leader.',
    roleNotAllowed: 'Onlooker accounts cannot operate OverCam. Use an Owner, Oversee, or Staff account.',

    subStart: 'Load / Unload',
    subItem: 'Item Pic',
    subFinish: 'Finish Truck',
    modePhoto: 'Photo',
    modeBarcode: 'Barcode',
    modeOcr: 'Label OCR',
    beginMuat: 'Begin Loading',
    finishMuat: 'Finish Loading',
    beginBongkar: 'Begin Unloading',
    finishBongkar: 'Finish Unloading',
    actOUT: 'STOCK OUT',
    actTRANSFER: 'TRANSFER',
    actIN: 'STOCK IN',
    customerLabel: 'Customer / Supplier Name',
    customerPlaceholder: 'e.g. PT Maju Jaya',
    plateLabel: 'Truck Plate / Bay',
    platePlaceholder: 'e.g. B 9231 XY',
    containerLabel: 'Container Number (optional)',
    containerPlaceholder: 'e.g. MSKU 123456-7',
    locationLabel: 'Location',
    noteLabel: 'Note / DO / SJ',
    notePlaceholder: 'Optional DO / SJ / remarks',
    pickTruckToFinish: 'Select which truck is finishing before snapping:',
    selectTruckFirst: 'Pick a Truck Above First',
    snapBeginMuat: 'Snap Begin Loading → Add to Pending',
    snapBeginBongkar: 'Snap Begin Unloading → Add to Pending',
    snapItemBtn: 'Snap Single Item → Attach to Truck',
    snapFinishFor: 'Snap Finish Pic',
    singleItemHint: 'Strictly 1 single item per photo for accuracy',
    pickItemBtn: 'Pick Item (Search / Barcode / OCR)',
    gradeLabel: 'Grade',
    standardGrade: 'Standard',
    qtyLabel: 'Qty',
    noPendingForItem: 'Start a Load / Unload truck first before snapping items.',
    cameraPermNeeded: 'OverCam needs camera access to snap proof photos and scan items.',
    grantCamera: 'Allow Camera',

    pendingSection: 'Unfinished Trucks (Pending)',
    finishedTodaySection: 'Finished Today (Daily Report)',
    dailyMuat: 'Loading',
    dailyBongkar: 'Unloading',
    dailyDone: 'Total Done',
    shareDailyReport: 'Share Daily Report',
    sharePendingAnnouncement: 'Share Pending Notice',
    adjustReview: 'Adjust / Review',
    finishPicBtn: 'Finish Pic',
    overdueAlert: 'Overdue — check truck & finish!',
    reminderTimer: 'Reminder',
    noPendingJobs: 'No unfinished trucks. Use Camera → Load/Unload to start a job.',
    noFinishedToday: 'No finished trucks yet today.',
    queuedBanner: 'finished job(s) waiting to sync when online',
    syncNow: 'Sync Now',

    editableNotice: 'Pending Job — you can fix Customer Name typos, adjust Qty, or retake photos before Finish.',
    lockedNotice: 'Finished Job — permanently locked and cannot be modified.',
    orderedBatchTitle: 'Ordered Photo Batch',
    retakePhoto: 'Retake',
    snapFinishNow: 'Snap Finish Pic',
    addAnotherItem: '+ Snap Another Item',
    finishLockSend: 'Finish, Lock & Send',
    finishLockQueue: 'Finish, Lock, Queue & Send',
    reshareLocked: 'Re-Share Locked Report (No Double Stock)',
    missingPreviewTitle: 'Minus-Stock Protection Preview',
    captionCopiedHint: 'Timeline list copied to clipboard — paste if WhatsApp leaves caption blank.',
    deletePendingJob: 'Discard Pending Job',
    reviseLockedBtn: 'Create Notarized Revision (Rev)',
    revOwnerOverseeOnly: 'Owner or Oversee can issue a notarized Rev while keeping original proofs intact.',
    revReasonLabel: 'Revision Reason (required for audit)',
    revReasonPlaceholder: 'e.g. Wrong qty counted on truck (10 -> 8), fixed with QC check',
    revTargetLabel: 'Target to Revise',
    revSubmitBtn: 'Notarize Rev & Adjust Stock',
    revHistoryTitle: 'Notarized Revision Audit Trail',
    revStockDeltaHint: 'Compensating stock movement will post to Stock Overseee + Drive copy stamped REV.',
    revSuccessMsg: 'Notarized revision saved and synced.',

    stampCustomer: 'Customer',
    stampContainer: 'Container',
    stampItem: 'Item',
    stampGrade: 'Grade',
    stampQty: 'Qty',
    stampLoc: 'Loc',
    stampNote: 'Note',
    stampBy: 'By',
    stampDuration: 'Duration',
    waPendingTitle: 'PENDING / NOT FINISHED',
    waTimeStart: 'Time Start',
    waNoItemsYet: 'No items snapped yet',
    waJournalCode: 'Journal Code',
    waItemsLoaded: 'Items Loaded',
    waItemsUnloaded: 'Items Unloaded',
    waSynced: 'Synced to Stock Oversee',
    waQueued: 'Offline — Auto-syncs when online',
    waDailyTitle: 'DAILY REPORT',

    missingHeader: 'Missing Qty Reminders',
    missingSub: 'Logged automatically when an OverCam Loading report exceeds Stock Oversee stock (main stock never goes below 0).',
    noShortages: 'All clear — no open missing quantity reminders.',
    shortageOpen: 'OPEN',
    shortageResolved: 'RESOLVED',
    resolveDeductBtn: 'Deduct After IN',
    resolveCountedBtn: 'Mark Counted',
    resolveCountedSupervisorOnly: 'Supervisor (Owner / Oversee) required to mark counted.',

    deviceSlotSection: 'Companion Device Slot',
    socialAppSection: 'Default Social Media App',
    defaultTimerSection: 'Default Pending Truck Timer',
    timemarkSection: 'Timemark Stamp Settings',
    ptNameLabel: 'PT / Company Name on Stamp',
    ptNamePlaceholder: 'Defaults to Stock Oversee team name',
    subtitleLabel: 'Branch / Warehouse Subtitle (optional)',
    subtitlePlaceholder: 'e.g. Gudang Cikarang',
    stampPositionLabel: 'Stamp Position',
    posBottom: 'Bottom',
    posTop: 'Top',
    saveTimemarkBtn: 'Save Team Timemark',
    driveSection: 'Owner Google Drive Backup',
    driveConnected: 'Connected',
    driveDisconnected: 'Not Connected',
    driveConnectBtn: 'Connect Owner Google Drive',
    driveDisconnectBtn: 'Disconnect Google Drive',
    driveOwnerOnly: 'Managed by the Stock Oversee Owner account.',
    uiLangSection: 'App UI Language (This Phone)',
    stampLangSection: 'Team Stamp & WhatsApp Language (Owner)',
    onlineLabel: 'Online',
    offlineLabel: 'Offline',
  },

  id: {
    tabCamera: 'Kamera',
    tabPending: 'Pending',
    tabMissing: 'Selisih',
    tabSettings: 'Setelan',

    loginTitle: 'OverCam',
    loginSub: 'Masuk dengan akun Stock Oversee (Owner / Staff / Oversee).',
    loginIdentifier: 'UserID / Username / Email',
    loginPassword: 'Kata Sandi',
    signIn: 'Masuk',
    signOut: 'Keluar',
    deviceBoundOther: 'Akun ini sudah terikat ke HP OverCam lain. Minta Team Leader untuk melepasnya.',
    deviceReplaceTitle: 'Ganti HP OverCam Owner?',
    deviceReplaceBody: 'Slot OverCam Owner terikat di HP lain. Pindahkan ke HP ini?',
    deviceReplaceBtn: 'Gunakan HP Ini',
    deviceRevoked: 'Perangkat OverCam ini telah dikeluarkan oleh Team Leader.',
    roleNotAllowed: 'Akun Onlooker tidak dapat memakai OverCam. Gunakan akun Owner, Oversee, atau Staff.',

    subStart: 'Muat / Bongkar',
    subItem: 'Foto Barang',
    subFinish: 'Selesai Truk',
    modePhoto: 'Foto',
    modeBarcode: 'Barcode',
    modeOcr: 'Scan Label',
    beginMuat: 'Mulai Muat',
    finishMuat: 'Selesai Muat',
    beginBongkar: 'Mulai Bongkar',
    finishBongkar: 'Selesai Bongkar',
    actOUT: 'BARANG KELUAR',
    actTRANSFER: 'PINDAH GUDANG',
    actIN: 'BARANG MASUK',
    customerLabel: 'Nama Customer / Supplier',
    customerPlaceholder: 'cth. PT Maju Jaya',
    plateLabel: 'Nopol Truk / Bay',
    platePlaceholder: 'cth. B 9231 XY',
    containerLabel: 'No. Kontainer (opsional)',
    containerPlaceholder: 'cth. MSKU 123456-7',
    locationLabel: 'Lokasi',
    noteLabel: 'Catatan / SJ / DO',
    notePlaceholder: 'Opsional SJ / DO / catatan',
    pickTruckToFinish: 'Pilih truk yang sudah selesai sebelum ambil foto:',
    selectTruckFirst: 'Pilih Truk di Atas Dahulu',
    snapBeginMuat: 'Foto Mulai Muat → Masuk Pending',
    snapBeginBongkar: 'Foto Mulai Bongkar → Masuk Pending',
    snapItemBtn: 'Foto 1 Barang → Masukkan ke Truk',
    snapFinishFor: 'Foto Selesai',
    singleItemHint: 'Wajib 1 barang per foto demi akurasi stok',
    pickItemBtn: 'Pilih Barang (Cari / Barcode / OCR)',
    gradeLabel: 'Grade',
    standardGrade: 'Standar',
    qtyLabel: 'Jumlah',
    noPendingForItem: 'Mulai pekerjaan Muat / Bongkar dahulu sebelum foto barang.',
    cameraPermNeeded: 'OverCam butuh izin kamera untuk foto laporan & scan barang.',
    grantCamera: 'Izinkan Kamera',

    pendingSection: 'Truk Belum Selesai (Pending)',
    finishedTodaySection: 'Truk Selesai Hari Ini (Laporan Harian)',
    dailyMuat: 'Muat',
    dailyBongkar: 'Bongkar',
    dailyDone: 'Total Selesai',
    shareDailyReport: 'Bagikan Laporan Harian',
    sharePendingAnnouncement: 'Kirim Info Pending',
    adjustReview: 'Edit / Cek',
    finishPicBtn: 'Foto Selesai',
    overdueAlert: 'Lewat batas waktu — cek truk & selesaikan!',
    reminderTimer: 'Pengingat',
    noPendingJobs: 'Tidak ada truk pending. Gunakan Kamera → Muat/Bongkar untuk mulai.',
    noFinishedToday: 'Belum ada truk selesai hari ini.',
    queuedBanner: 'pekerjaan selesai menunggu sinkron saat online',
    syncNow: 'Sinkron Sekarang',

    editableNotice: 'Pekerjaan Pending — Anda masih bisa perbaiki typo Nama Customer, Jumlah, atau foto sebelum Selesai.',
    lockedNotice: 'Pekerjaan Selesai — terkunci permanen dan tidak dapat diubah.',
    orderedBatchTitle: 'Urutan Foto Laporan',
    retakePhoto: 'Foto Ulang',
    snapFinishNow: 'Ambil Foto Selesai',
    addAnotherItem: '+ Tambah Foto Barang',
    finishLockSend: 'Selesai, Kunci & Kirim',
    finishLockQueue: 'Selesai, Kunci, Antre & Kirim',
    reshareLocked: 'Kirim Ulang Laporan (Stok Tidak Potong 2×)',
    missingPreviewTitle: 'Peringatan Proteksi Stok Minus',
    captionCopiedHint: 'Daftar teks disalin ke clipboard — tempel jika WhatsApp mengosongkan caption.',
    deletePendingJob: 'Hapus Pekerjaan Pending',
    reviseLockedBtn: 'Buat Revisi Ternotarisasi (Rev)',
    revOwnerOverseeOnly: 'Owner atau Oversee dapat membuat Rev ternotarisasi tanpa menghapus bukti asli.',
    revReasonLabel: 'Alasan Revisi (wajib untuk audit)',
    revReasonPlaceholder: 'cth. Salah hitung muatan di truk (10 -> 8), dikoreksi QC',
    revTargetLabel: 'Target Revisi',
    revSubmitBtn: 'Notarisasi Rev & Sesuaikan Stok',
    revHistoryTitle: 'Riwayat Audit Revisi Ternotarisasi',
    revStockDeltaHint: 'Mutasi penyesuaian stok dicatat ke Stock Overseee + salinan Drive berlabel REV.',
    revSuccessMsg: 'Revisi ternotarisasi tersimpan & tersinkron.',

    stampCustomer: 'Customer',
    stampContainer: 'Kontainer',
    stampItem: 'Barang',
    stampGrade: 'Grade',
    stampQty: 'Jml',
    stampLoc: 'Lokasi',
    stampNote: 'Catatan',
    stampBy: 'Oleh',
    stampDuration: 'Durasi',
    waPendingTitle: 'PENDING / BELUM SELESAI',
    waTimeStart: 'Jam Mulai',
    waNoItemsYet: 'Belum ada barang tercatat',
    waJournalCode: 'Kode Jurnal',
    waItemsLoaded: 'Barang Dimuat',
    waItemsUnloaded: 'Barang Dibongkar',
    waSynced: 'Tersinkron ke Stock Oversee',
    waQueued: 'Offline — Sinkron otomatis saat online',
    waDailyTitle: 'LAPORAN HARIAN',

    missingHeader: 'Pengingat Selisih Stok',
    missingSub: 'Tercatat otomatis bila laporan Muat melebihi stok tercatat (stok utama tidak pernah minus).',
    noShortages: 'Aman — tidak ada pengingat selisih stok.',
    shortageOpen: 'TERBUKA',
    shortageResolved: 'SELESAI',
    resolveDeductBtn: 'Potong Setelah IN',
    resolveCountedBtn: 'Tandai Sudah Cek',
    resolveCountedSupervisorOnly: 'Verifikasi atasan (Owner / Oversee) diperlukan untuk menandai sudah cek.',

    deviceSlotSection: 'Slot Perangkat Pendamping',
    socialAppSection: 'Aplikasi Sosial Media Utama',
    defaultTimerSection: 'Timer Pengingat Default',
    timemarkSection: 'Pengaturan Stempel Timemark',
    ptNameLabel: 'Nama PT / Perusahaan di Stempel',
    ptNamePlaceholder: 'Default memakai nama tim Stock Oversee',
    subtitleLabel: 'Subjudul Cabang / Gudang (opsional)',
    subtitlePlaceholder: 'cth. Gudang Cikarang',
    stampPositionLabel: 'Posisi Stempel',
    posBottom: 'Bawah',
    posTop: 'Atas',
    saveTimemarkBtn: 'Simpan Timemark Tim',
    driveSection: 'Backup Google Drive Owner',
    driveConnected: 'Terhubung',
    driveDisconnected: 'Belum Terhubung',
    driveConnectBtn: 'Hubungkan Google Drive Owner',
    driveDisconnectBtn: 'Putuskan Google Drive',
    driveOwnerOnly: 'Dikelola oleh akun Owner Stock Oversee.',
    uiLangSection: 'Bahasa Aplikasi (HP Ini)',
    stampLangSection: 'Bahasa Stempel & WhatsApp Tim (Owner)',
    onlineLabel: 'Online',
    offlineLabel: 'Offline',
  },

  ms: {
    tabCamera: 'Kamera',
    tabPending: 'Pending',
    tabMissing: 'Kurang',
    tabSettings: 'Tetapan',

    loginTitle: 'OverCam',
    loginSub: 'Log masuk dengan akaun Stock Oversee anda (Owner / Staff / Oversee).',
    loginIdentifier: 'UserID / Nama Pengguna / Emel',
    loginPassword: 'Kata Laluan',
    signIn: 'Log Masuk',
    signOut: 'Log Keluar',
    deviceBoundOther: 'Akaun ini sudah didaftarkan pada peranti OverCam lain. Minta Ketua Pasukan melepaskannya.',
    deviceReplaceTitle: 'Ganti Peranti OverCam Pemilik?',
    deviceReplaceBody: 'Slot OverCam Pemilik terikat pada telefon lain. Gantikan dengan telefon ini?',
    deviceReplaceBtn: 'Guna Telefon Ini',
    deviceRevoked: 'Peranti OverCam ini telah dilog keluar oleh Ketua Pasukan.',
    roleNotAllowed: 'Akaun Onlooker tidak dibenarkan guna OverCam. Sila guna akaun Owner, Oversee atau Staff.',

    subStart: 'Muat / Bongkar',
    subItem: 'Foto Item',
    subFinish: 'Tamat Lori',
    modePhoto: 'Foto',
    modeBarcode: 'Kod Bar',
    modeOcr: 'Imbas Label',
    beginMuat: 'Mula Muat',
    finishMuat: 'Selesai Muat',
    beginBongkar: 'Mula Bongkar',
    finishBongkar: 'Selesai Bongkar',
    actOUT: 'STOK KELUAR',
    actTRANSFER: 'PINDAH STOK',
    actIN: 'STOK MASUK',
    customerLabel: 'Nama Pelanggan / Pembekal',
    customerPlaceholder: 'cth. Syarikat Maju Sdn Bhd',
    plateLabel: 'No. Lori / Bay',
    platePlaceholder: 'cth. WXY 9231',
    containerLabel: 'No. Kontena (pilihan)',
    containerPlaceholder: 'cth. MSKU 123456-7',
    locationLabel: 'Lokasi',
    noteLabel: 'Nota / DO',
    notePlaceholder: 'Pilihan DO / catatan',
    pickTruckToFinish: 'Pilih lori mana yang tamat sebelum ambil foto:',
    selectTruckFirst: 'Pilih Lori Di Atas Dahulu',
    snapBeginMuat: 'Foto Mula Muat → Masuk Pending',
    snapBeginBongkar: 'Foto Mula Bongkar → Masuk Pending',
    snapItemBtn: 'Foto 1 Item → Lampirkan ke Lori',
    snapFinishFor: 'Foto Tamat',
    singleItemHint: 'Tepat 1 item setiap foto demi ketepatan stok',
    pickItemBtn: 'Pilih Item (Cari / Kod Bar / OCR)',
    gradeLabel: 'Gred',
    standardGrade: 'Standard',
    qtyLabel: 'Kuantiti',
    noPendingForItem: 'Mulakan kerja Muat / Bongkar dahulu sebelum foto item.',
    cameraPermNeeded: 'OverCam memerlukan akses kamera untuk foto bukti & imbas item.',
    grantCamera: 'Benarkan Kamera',

    pendingSection: 'Lori Belum Selesai (Pending)',
    finishedTodaySection: 'Lori Selesai Hari Ini (Laporan Harian)',
    dailyMuat: 'Muat',
    dailyBongkar: 'Bongkar',
    dailyDone: 'Jumlah Selesai',
    shareDailyReport: 'Kongsi Laporan Harian',
    sharePendingAnnouncement: 'Kongsi Info Pending',
    adjustReview: 'Laras / Semak',
    finishPicBtn: 'Foto Tamat',
    overdueAlert: 'Melebihi masa — semak lori & tamatkan!',
    reminderTimer: 'Peringatan',
    noPendingJobs: 'Tiada lori tertunda. Guna Kamera → Muat/Bongkar untuk mula.',
    noFinishedToday: 'Tiada lori selesai hari ini.',
    queuedBanner: 'kerja selesai menunggu segerak apabila online',
    syncNow: 'Segerak Sekarang',

    editableNotice: 'Kerja Pending — anda boleh betulkan ejaan Nama Pelanggan, Kuantiti atau foto sebelum Tamat.',
    lockedNotice: 'Kerja Selesai — dikunci kekal dan tidak boleh diubah.',
    orderedBatchTitle: 'Susunan Foto Laporan',
    retakePhoto: 'Ambil Semula',
    snapFinishNow: 'Ambil Foto Tamat',
    addAnotherItem: '+ Tambah Foto Item',
    finishLockSend: 'Selesai, Kunci & Hantar',
    finishLockQueue: 'Selesai, Kunci, Barisan & Hantar',
    reshareLocked: 'Kongsi Semula Laporan (Tiada Tolak 2×)',
    missingPreviewTitle: 'Pratonton Perlindungan Baki Kurang',
    captionCopiedHint: 'Senarai teks disalin ke papan keratan — tampal jika WhatsApp kosongkan kapsyen.',
    deletePendingJob: 'Padam Kerja Pending',
    reviseLockedBtn: 'Cipta Semakan Ternotari (Rev)',
    revOwnerOverseeOnly: 'Owner atau Oversee boleh cipta Rev ternotari sambil mengekalkan bukti asal.',
    revReasonLabel: 'Sebab Semakan (wajib untuk audit)',
    revReasonPlaceholder: 'cth. Salah kira kuantiti di lori (10 -> 8), dibetulkan QC',
    revTargetLabel: 'Sasaran Semakan',
    revSubmitBtn: 'Notari Rev & Laraskan Stok',
    revHistoryTitle: 'Jejak Audit Semakan Ternotari',
    revStockDeltaHint: 'Mutasi pelarasan stok direkod ke Stock Overseee + salinan Drive bertanda REV.',
    revSuccessMsg: 'Semakan ternotari disimpan & disegerakkan.',

    stampCustomer: 'Pelanggan',
    stampContainer: 'Kontena',
    stampItem: 'Item',
    stampGrade: 'Gred',
    stampQty: 'Kuantiti',
    stampLoc: 'Lokasi',
    stampNote: 'Nota',
    stampBy: 'Oleh',
    stampDuration: 'Tempoh',
    waPendingTitle: 'PENDING / BELUM TAMAT',
    waTimeStart: 'Masa Mula',
    waNoItemsYet: 'Tiada item direkodkan lagi',
    waJournalCode: 'Kod Jurnal',
    waItemsLoaded: 'Item Dimuat',
    waItemsUnloaded: 'Item Dibongkar',
    waSynced: 'Disegerakkan ke Stock Oversee',
    waQueued: 'Offline — Segerak automatik bila online',
    waDailyTitle: 'LAPORAN HARIAN',

    missingHeader: 'Peringatan Baki Kurang',
    missingSub: 'Direkod automatik apabila laporan Muat melebihi stok tercatat (stok utama tidak pernah negatif).',
    noShortages: 'Tiada peringatan baki kurang yang terbuka.',
    shortageOpen: 'TERBUKA',
    shortageResolved: 'SELESAI',
    resolveDeductBtn: 'Tolak Selepas Masuk',
    resolveCountedBtn: 'Tandakan Disemak',
    resolveCountedSupervisorOnly: 'Pengesahan penyelia (Owner / Oversee) diperlukan untuk tandakan disemak.',

    deviceSlotSection: 'Slot Peranti Pendamping',
    socialAppSection: 'Aplikasi Media Sosial Utama',
    defaultTimerSection: 'Pemasa Peringatan Lalai',
    timemarkSection: 'Tetapan Cop Timemark',
    ptNameLabel: 'Nama Syarikat / PT pada Cop',
    ptNamePlaceholder: 'Lalai guna nama pasukan Stock Oversee',
    subtitleLabel: 'Subtajuk Cawangan / Gudang (pilihan)',
    subtitlePlaceholder: 'cth. Gudang Shah Alam',
    stampPositionLabel: 'Kedudukan Cop',
    posBottom: 'Bawah',
    posTop: 'Atas',
    saveTimemarkBtn: 'Simpan Timemark Pasukan',
    driveSection: 'Sandaran Google Drive Pemilik',
    driveConnected: 'Disambungkan',
    driveDisconnected: 'Tidak Disambung',
    driveConnectBtn: 'Sambung Google Drive Pemilik',
    driveDisconnectBtn: 'Putuskan Google Drive',
    driveOwnerOnly: 'Diuruskan oleh akaun Pemilik Stock Oversee.',
    uiLangSection: 'Bahasa Aplikasi (Telefon Ini)',
    stampLangSection: 'Bahasa Cop & WhatsApp Pasukan (Pemilik)',
    onlineLabel: 'Dalam Talian',
    offlineLabel: 'Luar Talian',
  },
};

export function tr(lang: LangCode): Strings {
  return DICT[lang] ?? DICT.en;
}
