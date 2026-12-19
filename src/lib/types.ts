export type LangCode = 'en' | 'id' | 'ms';

export type Role = 'owner' | 'oversee' | 'staff' | 'onlooker';

export type SocialTarget = 'whatsapp' | 'whatsapp_business' | 'telegram' | 'share_sheet';

export type Location = {
  id: string;
  code: string;
  name: string;
  kind: 'warehouse' | 'store' | 'other';
  is_active: boolean;
};

export type Product = {
  id: string;
  barcode: string;
  name: string;
  unit: string;
  min_stock: number;
  is_active: boolean;
  category_id: string | null;
  structured: boolean;
  grade_id: string | null;
  brand_id: string | null;
  label_ids: string[];
  mark_ids: string[];
  size: string[];
  grade_note?: string | null;
};

export type GradeTerm = {
  id: string;
  name: string;
  aliases: string[];
};

export type StockRow = {
  product_id: string;
  barcode: string;
  product_name: string;
  unit: string;
  min_stock: number;
  location_id: string;
  location_code: string;
  location_name: string;
  qty: number;
  is_low: boolean;
};

export type TeamBrand = {
  team_id: string;
  team_name: string;
  logo?: string | null;
  primary?: string | null;
};

export type StampConfig = {
  /** Custom PT / Company Name on the Timemark stamp (falls back to team name). */
  pt_name: string;
  /** Optional branch / warehouse subtitle (e.g. "Gudang Cikarang"). */
  subtitle: string;
  show_logo: boolean;
  show_staff: boolean;
  show_location: boolean;
  show_note: boolean;
  show_ref: boolean;
  position: 'bottom' | 'top';
};

export const DEFAULT_STAMP_CONFIG: StampConfig = {
  pt_name: '',
  subtitle: '',
  show_logo: true,
  show_staff: true,
  show_location: true,
  show_note: true,
  show_ref: true,
  position: 'bottom',
};

export type JobType = 'MUAT' | 'BONGKAR';

export type JobStatus = 'pending' | 'finished';

export type SyncStatus = 'pending' | 'queued' | 'synced' | 'failed';

export type DriveUploadStatus = 'pending' | 'queued' | 'uploaded' | 'skipped' | 'failed';

export type JobPhoto = {
  /** Original captured raw image URI (used to re-render stamp cleanly if customer typo is fixed before Finish). */
  rawUri: string;
  /** Final stamped JPEG URI saved locally (re-generated on Finish or photo swap). */
  stampedUri: string | null;
  /** Real capture ISO timestamp — locked and non-tamperable. */
  capturedAt: string;
  /** Unbroken searchable photo code, e.g. DJ261219STF0201P01. */
  photoCode?: string | null;
  /** Uploaded Google Drive file link once backed up. */
  driveUrl?: string | null;
  /** Google Drive file ID once backed up. */
  driveFileId?: string | null;
};

export type JobItemAction = 'OUT' | 'TRANSFER' | 'IN';

export type JobItemLine = {
  id: string;
  /** Deterministic UUID used as p_client_id for idempotent Stock Oversee sync. */
  clientId: string;
  action: JobItemAction;
  productId: string;
  productName: string;
  productCode: string;
  unit: string;
  structured: boolean;
  gradeId: string | null;
  gradeName: string;
  qty: number;
  fromLocationId: string;
  fromLocationCode: string;
  toLocationId: string | null;
  toLocationCode: string | null;
  photo: JobPhoto;
  synced?: boolean;
  missingQty?: number;
  syncError?: string | null;
};

export type OverCamJob = {
  id: string;
  jobRef: string;
  /** Unbroken Staff-ID daily job code, e.g. DJ261219STF0201 or DJ261219STF02W7A01. */
  journalCode?: string | null;
  jobType: JobType;
  status: JobStatus;
  locationId: string;
  locationCode: string;
  customerName: string;
  /** Optional shipping container number (e.g. MSKU1234567). */
  containerNumber?: string;
  truckPlate: string;
  note: string;
  actorId: string;
  actorName: string;
  createdAt: string;
  finishedAt: string | null;
  /** Adjustable reminder threshold in minutes for unfinished pending jobs. */
  reminderMinutes: number;
  notificationId?: string | null;
  startPhoto: JobPhoto;
  items: JobItemLine[];
  finishPhoto: JobPhoto | null;
  syncStatus: SyncStatus;
  driveStatus: DriveUploadStatus;
  driveFolderUrl?: string | null;
  lastError?: string | null;
};

export type StockShortageRow = {
  id: string;
  team_id: string;
  location_id: string;
  to_location_id: string | null;
  product_id: string;
  grade_id: string | null;
  job_ref: string;
  journal_code?: string | null;
  kind: 'OUT' | 'TRANSFER';
  customer_name: string;
  container_number?: string | null;
  truck_plate: string | null;
  requested_qty: number;
  deducted_qty: number;
  missing_qty: number;
  status: 'open' | 'resolved' | 'dismissed';
  actor_name: string | null;
  scanned_at: string;
  note: string | null;
  resolved_by_name: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
  product_name: string;
  barcode: string;
  unit: string;
  grade_name: string | null;
  location_code: string;
  location_name: string;
  to_location_code: string | null;
};

export type Profile = {
  id: string;
  team_id: string | null;
  role: Role | null;
  display_name: string;
  user_code: string | null;
  username: string | null;
  is_active: boolean;
  can_transfer: boolean;
  all_locations: boolean;
  location_ids: string[];
};

export type DriveStatus = {
  connected: boolean;
  owner_email: string | null;
  connected_at: string | null;
  client_id: string | null;
};
