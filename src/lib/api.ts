import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import {
  DEFAULT_STAMP_CONFIG,
  type DriveStatus,
  type GradeTerm,
  type JobItemAction,
  type LangCode,
  type Location,
  type OverCamJob,
  type Product,
  type Profile,
  type StampConfig,
  type StockRow,
  type StockShortageRow,
  type TeamBrand,
  type TeamOvercamDrivePhoto,
  type NotarizedRevisionRow,
  type ReviseOvercamResult,
  type TeamOvercamJobRow,
} from './types';

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(await page(from, from + 999)) ?? [];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export async function resolveLogin(identifier: string): Promise<string> {
  const clean = identifier.trim().toLowerCase();
  if (clean.includes('@')) return clean;
  const { data, error } = await supabase.rpc('resolve_login', { p_identifier: clean });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function getMyProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, team_id, role, display_name, user_code, username, is_active, can_transfer, all_locations')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;

  let locationIds: string[] = [];
  if (!data.all_locations) {
    const { data: ml } = await supabase
      .from('member_locations')
      .select('location_id')
      .eq('profile_id', userId);
    locationIds = (ml ?? []).map((r: { location_id: string }) => r.location_id);
  }
  return {
    id: data.id,
    team_id: data.team_id,
    role: data.role,
    display_name: data.display_name || data.user_code || 'Staff',
    user_code: data.user_code,
    username: data.username,
    is_active: !!data.is_active,
    can_transfer: !!data.can_transfer,
    all_locations: !!data.all_locations,
    location_ids: locationIds,
  };
}

export async function getTeamBrand(teamId: string): Promise<TeamBrand | null> {
  const { data, error } = await supabase
    .from('teams')
    .select('id, name, theme')
    .eq('id', teamId)
    .maybeSingle();
  if (error || !data) return null;
  const theme = (data.theme ?? {}) as { logo?: string; primary?: string };
  return {
    team_id: data.id,
    team_name: data.name,
    logo: theme.logo ?? null,
    primary: theme.primary ?? null,
  };
}

export async function getTeamStampSettings(): Promise<{
  team_name: string;
  stamp_language: LangCode;
  stamp_config: StampConfig;
}> {
  const { data, error } = await supabase.rpc('get_team_stamp_settings');
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as {
    team_name?: string;
    stamp_language?: LangCode;
    stamp_config?: Partial<StampConfig>;
  };
  return {
    team_name: row.team_name ?? '',
    stamp_language: row.stamp_language === 'id' || row.stamp_language === 'ms' ? row.stamp_language : 'en',
    stamp_config: { ...DEFAULT_STAMP_CONFIG, ...(row.stamp_config ?? {}) },
  };
}

export async function setTeamStampSettings(
  lang: LangCode,
  config: StampConfig,
): Promise<{ stamp_language: LangCode; stamp_config: StampConfig }> {
  const { data, error } = await supabase.rpc('set_team_stamp_settings', {
    p_lang: lang,
    p_config: config,
  });
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as { stamp_language?: LangCode; stamp_config?: Partial<StampConfig> };
  return {
    stamp_language: row.stamp_language ?? lang,
    stamp_config: { ...DEFAULT_STAMP_CONFIG, ...(row.stamp_config ?? config) },
  };
}

export async function listLocations(): Promise<Location[]> {
  return allRows<Location>((from, to) =>
    supabase
      .from('locations')
      .select('id, code, name, kind, is_active')
      .eq('is_active', true)
      .order('created_at')
      .order('id')
      .range(from, to),
  );
}

const PRODUCT_COLS =
  'id, barcode, name, unit, min_stock, is_active, category_id, structured, grade_id, brand_id, label_ids, mark_ids, size, grade_note';

export async function listProducts(): Promise<Product[]> {
  return allRows<Product>((from, to) =>
    supabase
      .from('products')
      .select(PRODUCT_COLS)
      .eq('is_active', true)
      .order('name')
      .order('id')
      .range(from, to),
  );
}

export async function listGrades(): Promise<GradeTerm[]> {
  return allRows<GradeTerm>((from, to) =>
    supabase
      .from('recognition_terms')
      .select('id, name, aliases')
      .eq('kind', 'grade')
      .order('name')
      .order('id')
      .range(from, to),
  );
}

export async function stockAtLocation(locationId: string): Promise<StockRow[]> {
  const rows = await allRows<StockRow>((from, to) =>
    supabase
      .from('stock_overview')
      .select('product_id, barcode, product_name, unit, min_stock, location_id, location_code, location_name, qty, is_low')
      .eq('location_id', locationId)
      .order('product_id')
      .range(from, to),
  );
  return rows.map((r) => ({ ...r, qty: Number(r.qty), min_stock: Number(r.min_stock) }));
}

export type CameraMovementResult = {
  duplicate: boolean;
  movement_id: number | null;
  transfer_id?: string | null;
  shortage_id: string | null;
  deducted_qty?: number;
  missing_qty?: number;
};

export async function getNextJournalSeq(prefix: string): Promise<number> {
  const { data, error } = await supabase.rpc('get_next_journal_seq', { p_prefix: prefix });
  if (error) return 1;
  const n = Number(data);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

export async function recordCameraMovement(input: {
  clientId: string;
  scannedAt: string;
  kind: JobItemAction;
  productId: string;
  gradeId: string | null;
  pickGrade: boolean;
  qty: number;
  fromLocationId: string | null;
  toLocationId: string | null;
  jobRef: string;
  customerName: string;
  truckPlate: string;
  note: string;
  journalCode?: string | null;
  containerNumber?: string | null;
}): Promise<CameraMovementResult> {
  const { data, error } = await supabase.rpc('record_camera_movement', {
    p_client_id: input.clientId,
    p_scanned_at: input.scannedAt,
    p_kind: input.kind,
    p_product_id: input.productId,
    p_grade_id: input.gradeId,
    p_pick_grade: input.pickGrade,
    p_qty: input.qty,
    p_from: input.fromLocationId,
    p_to: input.toLocationId,
    p_job_ref: input.jobRef,
    p_customer_name: input.customerName,
    p_truck_plate: input.truckPlate || null,
    p_note: input.note || null,
    p_journal_code: input.journalCode || null,
    p_container_number: input.containerNumber || null,
  });
  if (error) throw new Error(error.message);
  return (data ?? { duplicate: false, movement_id: null, shortage_id: null }) as CameraMovementResult;
}

export async function upsertOvercamJob(job: OverCamJob): Promise<{ id: string; journal_code: string | null; locked: boolean }> {
  const { data, error } = await supabase.rpc('upsert_overcam_job', {
    p_id: job.id,
    p_job_ref: job.jobRef,
    p_job_type: job.jobType,
    p_location_id: job.locationId,
    p_customer_name: job.customerName,
    p_container_number: job.containerNumber?.trim() || null,
    p_truck_plate: job.truckPlate || null,
    p_note: job.note || null,
    p_started_at: job.startPhoto.capturedAt,
    p_finished_at: job.status === 'finished' ? job.finishedAt || new Date().toISOString() : null,
    p_status: job.status,
    p_journal_code: job.journalCode || null,
    p_item_count: job.items.length,
    p_drive_folder_url: job.driveFolderUrl || null,
    p_items_json: job.items.map((it) => ({
      action: it.action,
      product_id: it.productId,
      product_name: it.productName,
      grade: it.gradeName,
      qty: it.qty,
      unit: it.unit,
      captured_at: it.photo.capturedAt,
      photo_code: it.photo.photoCode || null,
      movement_id: null,
      missing_qty: it.missingQty ?? 0,
    })),
  });
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as { id?: string; journal_code?: string | null; locked?: boolean };
  return {
    id: row.id ?? job.id,
    journal_code: row.journal_code ?? job.journalCode ?? null,
    locked: !!row.locked,
  };
}

export async function saveFinishedJobAudit(job: OverCamJob): Promise<{ journal_code: string | null }> {
  const res = await upsertOvercamJob(job);
  return { journal_code: res.journal_code };
}

export async function upsertDriveMedia(input: {
  clientId: string;
  locationId: string | null;
  journalCode?: string | null;
  photoCode?: string | null;
  category: 'overcam_muat' | 'overcam_bongkar' | 'input' | 'output' | 'transfer' | 'adjust' | 'journal';
  direction: 'IN' | 'OUT' | 'TRANSFER' | 'ADJUST' | 'JOURNAL';
  phase: 'begin' | 'item' | 'finish' | 'doc' | 'note';
  customerName?: string | null;
  containerNumber?: string | null;
  truckPlate?: string | null;
  itemName?: string | null;
  qty?: number | null;
  unit?: string | null;
  overcamJobId?: string | null;
  movementId?: number | null;
  transferId?: string | null;
  docType?: string | null;
  docNumber?: string | null;
  jobRef?: string | null;
  filename: string;
  capturedAt: string;
  driveFileId?: string | null;
  driveFolderUrl?: string | null;
  driveWebViewLink?: string | null;
  uploadStatus: 'pending' | 'uploaded' | 'failed';
  lastError?: string | null;
  note?: string | null;
}): Promise<void> {
  const { error } = await supabase.rpc('upsert_drive_media', {
    p_client_id: input.clientId,
    p_location_id: input.locationId,
    p_journal_code: input.journalCode || null,
    p_photo_code: input.photoCode || null,
    p_category: input.category,
    p_direction: input.direction,
    p_phase: input.phase,
    p_customer_name: input.customerName || null,
    p_container_number: input.containerNumber || null,
    p_truck_plate: input.truckPlate || null,
    p_item_name: input.itemName || null,
    p_qty: input.qty ?? null,
    p_unit: input.unit || null,
    p_overcam_job_id: input.overcamJobId || null,
    p_movement_id: input.movementId ?? null,
    p_transfer_id: input.transferId || null,
    p_doc_type: input.docType || null,
    p_doc_number: input.docNumber || null,
    p_job_ref: input.jobRef || null,
    p_filename: input.filename,
    p_captured_at: input.capturedAt,
    p_drive_file_id: input.driveFileId || null,
    p_drive_folder_url: input.driveFolderUrl || null,
    p_drive_web_view_link: input.driveWebViewLink || null,
    p_upload_status: input.uploadStatus,
    p_last_error: input.lastError || null,
    p_note: input.note || null,
  });
  if (error) throw new Error(error.message);
}

export async function listStockShortages(): Promise<StockShortageRow[]> {
  const rows = check(
    await supabase
      .from('stock_shortages_list')
      .select('*')
      .order('status', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(200),
  );
  return (rows ?? []).map((r: StockShortageRow) => ({
    ...r,
    requested_qty: Number(r.requested_qty),
    deducted_qty: Number(r.deducted_qty),
    missing_qty: Number(r.missing_qty),
  }));
}

export async function resolveStockShortage(
  shortageId: string,
  mode: 'deduct_remaining' | 'mark_counted' | 'dismiss',
  note?: string,
): Promise<void> {
  const { error } = await supabase.rpc('resolve_stock_shortage', {
    p_shortage_id: shortageId,
    p_mode: mode,
    p_note: note ?? null,
  });
  if (error) throw new Error(error.message);
}

// ---------- Owner Google Drive Edge Functions ----------

async function invokeFn<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      throw new Error(payload?.error ?? error.message);
    }
    throw new Error(error.message);
  }
  return data as T;
}

export async function getDriveStatus(): Promise<DriveStatus> {
  return invokeFn<DriveStatus>('gdrive-auth', { action: 'status' });
}

export async function connectOwnerDrive(input: {
  code: string;
  redirectUri: string;
  codeVerifier?: string;
}): Promise<DriveStatus> {
  return invokeFn<DriveStatus>('gdrive-auth', {
    action: 'connect',
    code: input.code,
    redirect_uri: input.redirectUri,
    code_verifier: input.codeVerifier,
  });
}

export async function disconnectOwnerDrive(): Promise<void> {
  await invokeFn('gdrive-auth', { action: 'disconnect' });
}

export async function uploadPhotoToOwnerDrive(input: {
  clientId?: string;
  monthFolder: string;
  dayFolder: string;
  jobFolder: string;
  fileName: string;
  imageBase64: string;
  category?: 'overcam_muat' | 'overcam_bongkar' | 'input' | 'output' | 'transfer' | 'adjust' | 'journal';
  direction?: 'IN' | 'OUT' | 'TRANSFER' | 'ADJUST' | 'JOURNAL';
  phase?: 'begin' | 'item' | 'finish' | 'doc' | 'note';
  journalCode?: string | null;
  photoCode?: string | null;
  description?: string | null;
  locationId?: string | null;
  customerName?: string | null;
  containerNumber?: string | null;
  truckPlate?: string | null;
  itemName?: string | null;
  qty?: number | null;
  unit?: string | null;
  overcamJobId?: string | null;
  movementId?: number | null;
  transferId?: string | null;
  docType?: string | null;
  docNumber?: string | null;
  jobRef?: string | null;
  capturedAt?: string | null;
  note?: string | null;
}): Promise<{
  ok?: boolean;
  skipped?: boolean;
  reason?: string;
  file_id?: string | null;
  drive_file_id?: string | null;
  web_view_link?: string | null;
  drive_web_view_link?: string | null;
  folder_url?: string | null;
  drive_folder_url?: string | null;
  photo_code?: string | null;
}> {
  return invokeFn('gdrive-upload', {
    client_id: input.clientId ?? null,
    month_folder: input.monthFolder,
    day_folder: input.dayFolder,
    job_folder: input.jobFolder,
    file_name: input.fileName,
    image_base64: input.imageBase64,
    category: input.category ?? null,
    direction: input.direction ?? null,
    phase: input.phase ?? null,
    journal_code: input.journalCode ?? null,
    photo_code: input.photoCode ?? null,
    description: input.description ?? null,
    location_id: input.locationId ?? null,
    customer_name: input.customerName ?? null,
    container_number: input.containerNumber ?? null,
    truck_plate: input.truckPlate ?? null,
    item_name: input.itemName ?? null,
    qty: input.qty ?? null,
    unit: input.unit ?? null,
    overcam_job_id: input.overcamJobId ?? null,
    movement_id: input.movementId ?? null,
    transfer_id: input.transferId ?? null,
    doc_type: input.docType ?? null,
    doc_number: input.docNumber ?? null,
    job_ref: input.jobRef ?? null,
    captured_at: input.capturedAt ?? null,
    note: input.note ?? null,
  });
}

type RawOvercamJobRecord = {
  id: string;
  team_id: string;
  job_ref: string;
  journal_code: string | null;
  job_type: 'MUAT' | 'BONGKAR';
  status: 'pending' | 'finished';
  location_id: string;
  customer_name: string;
  container_number: string | null;
  truck_plate: string | null;
  note: string | null;
  started_at: string;
  finished_at: string | null;
  actor_id: string | null;
  actor_name: string;
  item_count: number;
  drive_folder_url: string | null;
  rev_count: number | null;
  last_rev_code: string | null;
  last_rev_reason: string | null;
  last_rev_at: string | null;
  last_rev_by: string | null;
  items_json: TeamOvercamJobRow['items'] | null;
};

type RawDriveMediaRecord = {
  id: string;
  overcam_job_id: string | null;
  journal_code: string | null;
  photo_code: string;
  phase: 'begin' | 'item' | 'finish' | 'doc' | 'note';
  direction: 'IN' | 'OUT' | 'TRANSFER' | 'ADJUST' | 'JOURNAL';
  item_name: string | null;
  qty: number | null;
  unit: string | null;
  filename: string | null;
  captured_at: string | null;
  drive_web_view_link: string | null;
  drive_folder_url: string | null;
  upload_status: 'pending' | 'uploaded' | 'failed';
  rev_number: number | null;
  parent_photo_code: string | null;
  rev_reason: string | null;
};

export async function listTeamOvercamJobs(limit = 200): Promise<TeamOvercamJobRow[]> {
  const [jobsRes, mediaRes, locRes] = await Promise.all([
    supabase
      .from('overcam_jobs')
      .select(
        'id, team_id, job_ref, journal_code, job_type, status, location_id, customer_name, container_number, truck_plate, note, started_at, finished_at, actor_id, actor_name, item_count, drive_folder_url, rev_count, last_rev_code, last_rev_reason, last_rev_at, last_rev_by, items_json',
      )
      .order('started_at', { ascending: false })
      .limit(limit),
    supabase
      .from('drive_media')
      .select(
        'id, overcam_job_id, journal_code, photo_code, phase, direction, item_name, qty, unit, filename, captured_at, drive_web_view_link, drive_folder_url, upload_status, rev_number, parent_photo_code, rev_reason',
      )
      .order('captured_at', { ascending: true })
      .limit(limit * 4),
    supabase.from('locations').select('id, code'),
  ]);

  if (jobsRes.error) throw new Error(jobsRes.error.message);
  const locCodeById = new Map<string, string>(
    ((locRes.data ?? []) as { id: string; code: string }[]).map((l) => [l.id, l.code]),
  );

  const byJobId = new Map<string, TeamOvercamDrivePhoto[]>();
  const byJournal = new Map<string, TeamOvercamDrivePhoto[]>();
  for (const m of (mediaRes.data ?? []) as RawDriveMediaRecord[]) {
    const item: TeamOvercamDrivePhoto = {
      id: m.id,
      journal_code: m.journal_code,
      photo_code: m.photo_code,
      phase: m.phase,
      direction: m.direction,
      item_name: m.item_name,
      qty: m.qty == null ? null : Number(m.qty),
      unit: m.unit,
      filename: m.filename,
      captured_at: m.captured_at,
      drive_web_view_link: m.drive_web_view_link,
      drive_folder_url: m.drive_folder_url,
      upload_status: m.upload_status,
      rev_number: Number(m.rev_number ?? 0),
      parent_photo_code: m.parent_photo_code,
      rev_reason: m.rev_reason,
    };
    if (m.overcam_job_id) {
      const list = byJobId.get(m.overcam_job_id) ?? [];
      list.push(item);
      byJobId.set(m.overcam_job_id, list);
    }
    if (m.journal_code) {
      const list = byJournal.get(m.journal_code) ?? [];
      list.push(item);
      byJournal.set(m.journal_code, list);
    }
  }

  return ((jobsRes.data ?? []) as RawOvercamJobRecord[]).map((row) => {
    const fromId = byJobId.get(row.id) ?? [];
    const fromCode = row.journal_code ? (byJournal.get(row.journal_code) ?? []) : [];
    const seenIds = new Set<string>();
    const photos: TeamOvercamDrivePhoto[] = [];
    for (const p of [...fromId, ...fromCode]) {
      if (seenIds.has(p.id)) continue;
      seenIds.add(p.id);
      photos.push(p);
    }
    return {
      id: row.id,
      team_id: row.team_id,
      job_ref: row.job_ref,
      journal_code: row.journal_code,
      job_type: row.job_type,
      status: row.status,
      location_id: row.location_id,
      location_code: locCodeById.get(row.location_id) ?? 'LOC',
      customer_name: row.customer_name,
      container_number: row.container_number,
      truck_plate: row.truck_plate,
      note: row.note,
      started_at: row.started_at,
      finished_at: row.finished_at,
      actor_id: row.actor_id,
      actor_name: row.actor_name,
      item_count: Number(row.item_count ?? 0),
      drive_folder_url: row.drive_folder_url ?? photos.find((p) => p.drive_folder_url)?.drive_folder_url ?? null,
      rev_count: Number(row.rev_count ?? 0),
      last_rev_code: row.last_rev_code,
      last_rev_reason: row.last_rev_reason,
      last_rev_at: row.last_rev_at,
      last_rev_by: row.last_rev_by,
      items: Array.isArray(row.items_json) ? row.items_json : [],
      photos,
    };
  });
}

export async function getTeamOvercamJob(id: string): Promise<TeamOvercamJobRow | null> {
  const { data: rowData, error } = await supabase
    .from('overcam_jobs')
    .select(
      'id, team_id, job_ref, journal_code, job_type, status, location_id, customer_name, container_number, truck_plate, note, started_at, finished_at, actor_id, actor_name, item_count, drive_folder_url, rev_count, last_rev_code, last_rev_reason, last_rev_at, last_rev_by, items_json',
    )
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!rowData) return null;
  const row = rowData as RawOvercamJobRecord;

  const filterExpr = row.journal_code
    ? `overcam_job_id.eq.${row.id},journal_code.eq.${row.journal_code}`
    : `overcam_job_id.eq.${row.id}`;
  const [mediaRes, locRes] = await Promise.all([
    supabase
      .from('drive_media')
      .select(
        'id, overcam_job_id, journal_code, photo_code, phase, direction, item_name, qty, unit, filename, captured_at, drive_web_view_link, drive_folder_url, upload_status, rev_number, parent_photo_code, rev_reason',
      )
      .or(filterExpr)
      .order('captured_at', { ascending: true }),
    supabase.from('locations').select('id, code').eq('id', row.location_id).maybeSingle(),
  ]);

  const photos: TeamOvercamDrivePhoto[] = ((mediaRes.data ?? []) as RawDriveMediaRecord[]).map((m) => ({
    id: m.id,
    journal_code: m.journal_code,
    photo_code: m.photo_code,
    phase: m.phase,
    direction: m.direction,
    item_name: m.item_name,
    qty: m.qty == null ? null : Number(m.qty),
    unit: m.unit,
    filename: m.filename,
    captured_at: m.captured_at,
    drive_web_view_link: m.drive_web_view_link,
    drive_folder_url: m.drive_folder_url,
    upload_status: m.upload_status,
    rev_number: Number(m.rev_number ?? 0),
    parent_photo_code: m.parent_photo_code,
    rev_reason: m.rev_reason,
  }));

  return {
    id: row.id,
    team_id: row.team_id,
    job_ref: row.job_ref,
    journal_code: row.journal_code,
    job_type: row.job_type,
    status: row.status,
    location_id: row.location_id,
    location_code: (locRes.data as { code?: string } | null)?.code ?? 'LOC',
    customer_name: row.customer_name,
    container_number: row.container_number,
    truck_plate: row.truck_plate,
    note: row.note,
    started_at: row.started_at,
    finished_at: row.finished_at,
    actor_id: row.actor_id,
    actor_name: row.actor_name,
    item_count: Number(row.item_count ?? 0),
    drive_folder_url: row.drive_folder_url ?? photos.find((p) => p.drive_folder_url)?.drive_folder_url ?? null,
    rev_count: Number(row.rev_count ?? 0),
    last_rev_code: row.last_rev_code,
    last_rev_reason: row.last_rev_reason,
    last_rev_at: row.last_rev_at,
    last_rev_by: row.last_rev_by,
    items: Array.isArray(row.items_json) ? row.items_json : [],
    photos,
  };
}

export async function reviseOvercamJobItem(input: {
  overcamJobId: string;
  itemId?: string | null;
  reason: string;
  newCustomerName?: string | null;
  newContainerNumber?: string | null;
  newTruckPlate?: string | null;
  newNote?: string | null;
  newProductId?: string | null;
  newGradeId?: string | null;
  newPickGrade?: boolean;
  newQty?: number | null;
}): Promise<ReviseOvercamResult> {
  const { data, error } = await supabase.rpc('revise_overcam_job_item', {
    p_overcam_job_id: input.overcamJobId,
    p_item_id: input.itemId ?? null,
    p_reason: input.reason.trim(),
    p_new_customer_name: input.newCustomerName ?? null,
    p_new_container_number: input.newContainerNumber ?? null,
    p_new_truck_plate: input.newTruckPlate ?? null,
    p_new_note: input.newNote ?? null,
    p_new_product_id: input.newProductId ?? null,
    p_new_grade_id: input.newGradeId ?? null,
    p_new_pick_grade: Boolean(input.newPickGrade),
    p_new_qty: input.newQty ?? null,
  });
  if (error) throw new Error(error.message);
  return data as ReviseOvercamResult;
}

export async function notarizeDriveRevision(input: {
  revCode: string;
  revNumber: number;
  journalCode?: string | null;
  origPhotoCode?: string | null;
  originalDriveFileId?: string | null;
  driveFolderUrl?: string | null;
  revisedItemName: string;
  customerName?: string | null;
  containerNumber?: string | null;
  truckPlate?: string | null;
  action?: string | null;
  reason: string;
  qty?: number | null;
  unit?: string | null;
  overcamJobId: string;
  locationId: string;
  category?: string;
  phase?: 'begin' | 'item' | 'finish';
  notarizedRevisionId?: string;
  sha256Hash?: string;
  monthFolder?: string;
  dayFolder?: string;
  jobFolder?: string;
}): Promise<{
  ok?: boolean;
  skipped?: boolean;
  reason?: string;
  drive_file_id?: string | null;
  drive_web_view_link?: string | null;
  drive_folder_url?: string | null;
  filename?: string | null;
}> {
  const { data, error } = await supabase.functions.invoke('gdrive-upload', {
    body: {
      action: 'notarize_revision',
      rev_code: input.revCode,
      rev_number: input.revNumber,
      journal_code: input.journalCode ?? null,
      orig_photo_code: input.origPhotoCode ?? null,
      original_drive_file_id: input.originalDriveFileId ?? null,
      drive_folder_url: input.driveFolderUrl ?? null,
      revised_item_name: input.revisedItemName,
      customer_name: input.customerName ?? null,
      container_number: input.containerNumber ?? null,
      truck_plate: input.truckPlate ?? null,
      direction: input.action ?? 'ADJUST',
      reason: input.reason,
      qty: input.qty ?? null,
      unit: input.unit ?? null,
      overcam_job_id: input.overcamJobId,
      location_id: input.locationId,
      category: input.category ?? 'journal',
      phase: input.phase ?? 'item',
      notarized_revision_id: input.notarizedRevisionId ?? null,
      sha256_hash: input.sha256Hash ?? null,
      month_folder: input.monthFolder ?? null,
      day_folder: input.dayFolder ?? null,
      job_folder: input.jobFolder ?? null,
    },
  });
  if (error) throw new Error(error.message);
  return (data ?? {}) as {
    ok?: boolean;
    skipped?: boolean;
    reason?: string;
    drive_file_id?: string | null;
    drive_web_view_link?: string | null;
    drive_folder_url?: string | null;
    filename?: string | null;
  };
}

export async function listJobNotarizedRevisions(jobId: string): Promise<NotarizedRevisionRow[]> {
  const { data, error } = await supabase
    .from('notarized_revisions')
    .select('*')
    .or(`entity_id.eq.${jobId},entity_id.like.${jobId}:%`)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as NotarizedRevisionRow[];
}
