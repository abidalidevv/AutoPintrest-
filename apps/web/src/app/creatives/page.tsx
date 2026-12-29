'use client';

import React, { useState } from 'react';
import { publishingApi } from '@/lib/api/publishing.api';
import { WordPressDeliveryModal } from '@/components/WordPressDeliveryModal';
import Link from 'next/link';
import {
  Images,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Eye,
  Sparkles,
  ArrowRight,
  Check,
  X,
  Download,
  CheckSquare,
  Square,
  LayoutGrid,
  List,
  Edit3,
  RotateCcw,
  Archive,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  SlidersHorizontal,
  Calendar,
} from 'lucide-react';
import {
  useCreatives,
  useApproveCreative,
  useRejectCreative,
  useReviewCreative,
  useSelectCreative,
  useArchiveCreative,
  useRegenerateCreative,
  useUpdateCreative,
  useBulkSelectCreatives,
  useBulkActionCreatives,
  useCampaigns,
  useNiches,
  usePinterestAccounts,
  useSchedulePins,
} from '@/hooks';
import { resolveAssetUrl } from '@/lib/api-client';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';
import { PinStatus, PinCreative } from '@/lib/api/creatives.api';

export default function CreativesPage() {
  // Query & Filter State
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [campaignFilter, setCampaignFilter] = useState<string>('ALL');
  const [nicheFilter, setNicheFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'quality_desc' | 'quality_asc'>('newest');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit] = useState(24);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Selection State
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [wpDeliveryTarget, setWpDeliveryTarget] = useState<{ websiteId: string; campaignId?: string; creativeIds: string[] } | null>(null);

  // Inspect / Edit Modal State
  const [inspectCreative, setInspectCreative] = useState<PinCreative | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editAlt, setEditAlt] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  // Queries
  const {
    data: creativesRes,
    isLoading,
    error,
    refetch,
  } = useCreatives({
    status: statusFilter === 'ALL' ? undefined : (statusFilter as PinStatus),
    campaignId: campaignFilter === 'ALL' ? undefined : campaignFilter,
    nicheId: nicheFilter === 'ALL' ? undefined : nicheFilter,
    search: search.trim() ? search.trim() : undefined,
    sortBy,
    page,
    limit,
  });

  const { data: campaignsRes } = useCampaigns();
  const { data: nichesRes } = useNiches();
  const { data: pinterestAccountsRes } = usePinterestAccounts();

  const campaigns = campaignsRes?.data ?? [];
  const niches = nichesRes?.data ?? [];
  const pinterestAccounts = pinterestAccountsRes?.data ?? [];

  // Mutations
  const approveMutation = useApproveCreative();
  const rejectMutation = useRejectCreative();
  const reviewMutation = useReviewCreative();
  const selectMutation = useSelectCreative();
  const archiveMutation = useArchiveCreative();
  const regenerateMutation = useRegenerateCreative();
  const updateMutation = useUpdateCreative();
  const bulkSelectMutation = useBulkSelectCreatives();
  const bulkActionMutation = useBulkActionCreatives();
  const schedulePinsMutation = useSchedulePins();

  // Schedule Modal State
  const [scheduleCreativeIds, setScheduleCreativeIds] = useState<string[] | null>(null);
  const [scheduleAccountId, setScheduleAccountId] = useState('');
  const [scheduleBoardId, setScheduleBoardId] = useState('');
  const [scheduleDateTime, setScheduleDateTime] = useState('');
  const [scheduleIntervalMin, setScheduleIntervalMin] = useState(60);
  const [confirmRoute, setConfirmRoute] = useState(false);
  const [schedulePublishNow, setSchedulePublishNow] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [preview, setPreview] = useState<{ key: string; slots: { creativeId: string; scheduledFor: string }[] } | null>(null);
  const [scheduleFeedback, setScheduleFeedback] = useState<string | null>(null);

  // External CSV / RSS Export Modal State
  const [exportCreativeIds, setExportCreativeIds] = useState<string[] | null>(null);
  const [exportChannel, setExportChannel] = useState<'CSV' | 'RSS'>('CSV');
  const [exportBoardName, setExportBoardName] = useState('');
  const [exportDateTime, setExportDateTime] = useState('');
  const [exportIntervalMin, setExportIntervalMin] = useState(60);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportPreview, setExportPreview] = useState<{
    previewId: string;
    headers: string[];
    rows: string[][];
    websiteId: string;
  } | null>(null);

  const creatives = creativesRes?.data ?? [];
  const total = creativesRes?.total ?? 0;
  const totalPages = creativesRes?.totalPages ?? 1;

  // Toggle selection of individual item
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  // Toggle select all on CURRENT PAGE only
  const selectAllCurrentPage = () => {
    const currentPageIds = creatives.map((c) => c.id);
    const allSelected = currentPageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !currentPageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...currentPageIds])));
    }
  };

  const handleBulkSelectForPublishing = async () => {
    if (selectedIds.length === 0) return;
    try {
      await bulkSelectMutation.mutateAsync(selectedIds);
      setSelectedIds([]);
    } catch (err: any) {
      alert(`Bulk select failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleBulkAction = async (
    action: 'APPROVE' | 'REJECT' | 'REVIEW' | 'ARCHIVE' | 'REGENERATE',
  ) => {
    if (selectedIds.length === 0) return;
    let reason: string | undefined;
    if (action === 'REJECT') {
      const input = prompt('Please provide a reason for bulk rejection (optional):');
      if (input === null) return;
      reason = input.trim() || undefined;
    } else if (action === 'ARCHIVE') {
      if (!confirm(`Are you sure you want to archive ${selectedIds.length} creative(s)?`)) return;
    }

    try {
      await bulkActionMutation.mutateAsync({ ids: selectedIds, action, reason });
      setSelectedIds([]);
    } catch (err: any) {
      alert(`Bulk action failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const openInspectModal = (creative: PinCreative) => {
    setInspectCreative(creative);
    setEditTitle(creative.title);
    setEditDesc(creative.description);
    setEditUrl(creative.destinationUrl);
    setEditAlt(creative.altText || '');
    setIsEditing(false);
  };

  const handleSaveMetadata = async () => {
    if (!inspectCreative) return;
    try {
      const updated = await updateMutation.mutateAsync({
        id: inspectCreative.id,
        input: {
          title: editTitle,
          description: editDesc,
          destinationUrl: editUrl,
          altText: editAlt,
        },
      });
      setInspectCreative({ ...inspectCreative, ...updated });
      setIsEditing(false);
      refetch();
    } catch (err: any) {
      alert(`Failed to save changes: ${err?.message || 'Unknown error'}`);
    }
  };

  const getFullImageUrl = (url?: string | null) => {
    const resolved = resolveAssetUrl(url);
    return resolved || null;
  };

  const openScheduleModal = (ids: string[]) => {
    setPreview(null);
    setConfirmRoute(false);
    setScheduleAccountId('');
    setScheduleBoardId('');
    const inFiveMins = new Date(Date.now() + 5 * 60 * 1000);
    const localIso = new Date(inFiveMins.getTime() - inFiveMins.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setScheduleDateTime(localIso);
    setScheduleIntervalMin(60);
    setSchedulePublishNow(false);
    setScheduleCreativeIds(ids);
  };

  const scheduleKey = JSON.stringify([scheduleCreativeIds, scheduleAccountId, scheduleBoardId, scheduleDateTime,
    scheduleIntervalMin, confirmRoute, schedulePublishNow]);
  const slots = preview?.key === scheduleKey ? preview.slots : null;

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleCreativeIds || scheduleCreativeIds.length === 0) return;
    if (!scheduleAccountId || !scheduleBoardId) {
      alert('Please select a connected Pinterest account and destination board first.');
      return;
    }
    try {
      const request = {
        creativeIds: scheduleCreativeIds,
        accountId: scheduleAccountId,
        boardId: scheduleBoardId,
        confirmRoute,
        scheduledFor: schedulePublishNow ? undefined : new Date(scheduleDateTime).toISOString(),
        intervalMinutes: Number(scheduleIntervalMin),
        publishNow: schedulePublishNow,
      };
      if (!schedulePublishNow && !slots) {
        setPreviewBusy(true);
        try {
          const result = await publishingApi.schedule({ ...request, preview: true });
          setPreview({ key: scheduleKey, slots: result.pins });
        } finally {
          setPreviewBusy(false);
        }
        return;
      }
      const res = await schedulePinsMutation.mutateAsync(request);
      setScheduleCreativeIds(null);
      setSelectedIds([]);
      setScheduleFeedback(res.message || `Scheduled ${res.count} Pin(s) into Publishing Queue!`);
      setTimeout(() => setScheduleFeedback(null), 6000);
    } catch (err: any) {
      alert(`Scheduling failed: ${err?.message || 'Only SELECTED or APPROVED creatives can be scheduled.'}`);
    }
  };

  const resolveCreativeWebsiteId = (c: PinCreative) =>
    c.campaign?.website?.id || campaigns.find((camp) => camp.id === c.campaignId)?.websiteId;

  const openExportModal = (ids: string[]) => {
    const selectedCreatives = creatives.filter((c) => ids.includes(c.id));
    const siteIds = new Set(selectedCreatives.map(resolveCreativeWebsiteId).filter(Boolean));
    if (siteIds.size !== 1) {
      alert('Select approved creatives belonging to ONE website for CSV/RSS export.');
      return;
    }
    const inTenMins = new Date(Date.now() + 10 * 60 * 1000);
    const localIso = new Date(inTenMins.getTime() - inTenMins.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setExportCreativeIds(ids);
    setExportChannel('CSV');
    setExportBoardName('');
    setExportDateTime(localIso);
    setExportIntervalMin(60);
    setExportPreview(null);
  };

  const handleExportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exportCreativeIds || exportCreativeIds.length === 0) return;
    const selectedCreatives = creatives.filter((c) => exportCreativeIds.includes(c.id));
    const websiteId = selectedCreatives[0] ? resolveCreativeWebsiteId(selectedCreatives[0]) : undefined;
    if (!websiteId) {
      alert('Could not determine website ID for selected creatives.');
      return;
    }
    setExportBusy(true);
    try {
      const payload = {
        websiteId,
        creativeIds: exportCreativeIds,
        boardName: exportBoardName.trim(),
        channel: exportChannel,
        scheduledFor: new Date(exportDateTime).toISOString(),
        intervalMinutes: Number(exportIntervalMin),
        previewId: exportPreview?.previewId,
      };
      const res = await publishingApi.exportPack(payload);
      if (res.preview && res.previewId) {
        setExportPreview({
          previewId: res.previewId,
          headers: res.headers,
          rows: res.rows,
          websiteId,
        });
      } else if (res.confirmed) {
        if (exportChannel === 'CSV' && res.csvContent) {
          const blob = new Blob([res.csvContent], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `pinpilot-pinterest-bulk-${(res.batchId || 'export').slice(0, 8)}.csv`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }
        setExportCreativeIds(null);
        setSelectedIds([]);
        setExportPreview(null);
        refetch();
        setScheduleFeedback(
          res.message || `Confirmed ${exportChannel} release (${res.totalItems} items).`,
        );
        setTimeout(() => setScheduleFeedback(null), 6000);
      }
    } catch (err: any) {
      alert(`Export failed: ${err?.message || 'Verification failed.'}`);
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {scheduleFeedback && (
        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{scheduleFeedback}</span>
          </div>
          <Link href="/queue" className="font-bold underline hover:text-emerald-900">
            Open Publishing Queue &rarr;
          </Link>
        </div>
      )}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Creative Asset Studio & Inventory
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2.5 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              {total} Total Assets
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Search, review, edit metadata, and select 1000×1500 Pin graphics for Pinterest scheduling.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/campaigns"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm"
          >
            <Sparkles className="h-4 w-4" />
            Bulk Generate Pins
          </Link>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="space-y-3">
        {/* Status Filter Pills */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-thin">
          {[
            'ALL',
            'DRAFT',
            'REVIEWED',
            'SELECTED',
            'APPROVED',
            'SCHEDULED',
            'PUBLISHED',
            'REJECTED',
            'ARCHIVED',
          ].map((st) => (
            <button
              key={st}
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 cursor-pointer ${statusFilter === st
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
            >
              {st.replace(/_/g, ' ')}
            </button>
          ))}
        </div>

        {/* Secondary Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search title, description or destination..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {/* Campaign Filter */}
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 font-medium">Campaign:</label>
            <select
              value={campaignFilter}
              onChange={(e) => {
                setCampaignFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"
            >
              <option value="ALL">All Campaigns</option>
              {campaigns.map((camp) => (
                <option key={camp.id} value={camp.id}>
                  {camp.name}
                </option>
              ))}
            </select>
          </div>

          {/* Niche Filter */}
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 font-medium">Niche:</label>
            <select
              value={nicheFilter}
              onChange={(e) => {
                setNicheFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"
            >
              <option value="ALL">All Niches</option>
              {niches.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </div>

          {/* Sort By */}
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 font-medium">Sort:</label>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as any);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="quality_desc">Quality (High → Low)</option>
              <option value="quality_asc">Quality (Low → High)</option>
            </select>
          </div>

          {/* Grid / List View Toggle */}
          <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1 rounded ${viewMode === 'grid'
                ? 'bg-white dark:bg-slate-900 shadow-xs text-blue-600'
                : 'text-slate-400 hover:text-slate-600'
                }`}
              title="Grid View"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1 rounded ${viewMode === 'list'
                ? 'bg-white dark:bg-slate-900 shadow-xs text-blue-600'
                : 'text-slate-400 hover:text-slate-600'
                }`}
              title="List View"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Action & Selection Toolbar */}
      {creatives.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-2">
            <button
              onClick={selectAllCurrentPage}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-blue-600 cursor-pointer"
            >
              {creatives.every((c) => selectedIds.includes(c.id)) && creatives.length > 0 ? (
                <CheckSquare className="h-4 w-4 text-blue-600" />
              ) : (
                <Square className="h-4 w-4 text-slate-400" />
              )}
              <span>
                {selectedIds.length > 0
                  ? `${selectedIds.length} Selected`
                  : 'Select All on Page'}
              </span>
            </button>
            {selectedIds.length > 0 && (
              <button
                onClick={() => setSelectedIds([])}
                className="text-[11px] text-slate-500 hover:text-rose-600 underline"
              >
                Clear Selection
              </button>
            )}
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => handleBulkAction('REVIEW')}
                disabled={bulkActionMutation.isPending}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition"
              >
                Mark Reviewed
              </button>
              <button
                onClick={handleBulkSelectForPublishing}
                disabled={bulkSelectMutation.isPending}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition shadow-sm"
              >
                Select for Publishing
              </button>
              <button
                onClick={() => handleBulkAction('APPROVE')}
                disabled={bulkActionMutation.isPending}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition"
              >
                Approve
              </button>
              <button
                onClick={() => openScheduleModal(selectedIds)}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition shadow-sm flex items-center gap-1 cursor-pointer"
              >
                <Calendar className="h-3.5 w-3.5" />
                Schedule ({selectedIds.length})
              </button>
              <button
                onClick={() => openExportModal(selectedIds)}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition shadow-sm flex items-center gap-1 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV / RSS ({selectedIds.length})
              </button>
              <button
                onClick={() => {
                  const first = creatives.find((c: any) => c.id === selectedIds[0]) as any;
                  const siteId = first?.campaign?.websiteId || first?.websiteId;
                  if (!siteId) {
                    window.alert('Select creatives linked to a website to open WordPress Connector delivery.');
                    return;
                  }
                  setWpDeliveryTarget({
                    websiteId: siteId,
                    campaignId: first?.campaignId,
                    creativeIds: [...selectedIds],
                  });
                }}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition shadow-sm flex items-center gap-1 cursor-pointer"
              >
                WP Connector ({selectedIds.length})
              </button>
              <button
                onClick={() => handleBulkAction('REGENERATE')}
                disabled={bulkActionMutation.isPending}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition"
              >
                Regenerate
              </button>
              <button
                onClick={() => handleBulkAction('REJECT')}
                disabled={bulkActionMutation.isPending}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition"
              >
                Reject
              </button>
              <button
                onClick={() => handleBulkAction('ARCHIVE')}
                disabled={bulkActionMutation.isPending}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 transition"
              >
                Archive
              </button>
            </div>
          )}
        </div>
      )}

      {/* Content Area */}
      {isLoading ? (
        <LoadingState message="Loading creative assets from PostgreSQL..." />
      ) : error ? (
        <ErrorState
          message={error instanceof Error ? error.message : 'Failed to load creatives.'}
          onRetry={refetch}
        />
      ) : creatives.length === 0 ? (
        <EmptyState
          title="No Creative Assets Found"
          description="Synthesize new batch pins from your campaign briefs, or adjust your status, search, or campaign filters."
          actionLabel="Go to Campaigns"
          onAction={() => (window.location.href = '/campaigns')}
          icon={Images}
        />
      ) : viewMode === 'grid' ? (
        /* GRID VIEW */
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {creatives.map((c) => {
            const isSelected = selectedIds.includes(c.id);
            const fullImageUrl = getFullImageUrl(c.imageUrl);
            const cardImageUrl = getFullImageUrl(c.thumbnailUrl || c.imageUrl);

            return (
              <div
                key={c.id}
                className={`rounded-xl border bg-white overflow-hidden shadow-xs dark:bg-slate-900 flex flex-col justify-between group transition ${isSelected
                  ? 'border-blue-500 ring-2 ring-blue-500/20'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  }`}
              >
                <div>
                  {/* 2:3 Pin Preview */}
                  <div
                    onClick={() => openInspectModal(c)}
                    className="relative aspect-[2/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800 cursor-pointer"
                  >
                    {cardImageUrl ? (
                      <img
                        src={cardImageUrl}
                        alt={c.title}
                        className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                        loading="lazy"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-xs text-slate-400 font-semibold">
                        1000×1500 PIN PREVIEW
                      </div>
                    )}

                    {/* Selection Checkbox */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(c.id);
                      }}
                      className="absolute top-2 left-2 p-1 rounded bg-black/60 text-white hover:bg-black/80 transition backdrop-blur-sm cursor-pointer z-10"
                      title="Select Creative"
                    >
                      {isSelected ? (
                        <CheckSquare className="h-4 w-4 text-blue-400" />
                      ) : (
                        <Square className="h-4 w-4 text-white/80" />
                      )}
                    </button>

                    {/* Quality Score Badge */}
                    <div className="absolute top-2 right-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-600 text-white shadow">
                        {c.qualityScore ?? 85} / 100
                      </span>
                    </div>

                    {/* Concept Badge */}
                    {c.conceptNumber && (
                      <div className="absolute bottom-2 left-2">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-black/70 text-white backdrop-blur-sm">
                          Concept #{c.conceptNumber}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Meta */}
                  <div className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider truncate max-w-[150px]">
                        {c.campaign?.name || 'Active Campaign'}
                      </span>
                      {c.campaign?.niche?.name && (
                        <span className="text-[10px] text-slate-400">
                          {c.campaign.niche.name}
                        </span>
                      )}
                    </div>
                    <h3
                      onClick={() => openInspectModal(c)}
                      className="font-bold text-xs text-slate-900 dark:text-white line-clamp-2 leading-snug cursor-pointer hover:text-blue-600"
                    >
                      {c.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 line-clamp-2">{c.description}</p>
                  </div>
                </div>

                {/* Footer Status & Actions */}
                <div className="p-4 pt-0 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 mt-2">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${c.status === 'APPROVED' || c.status === 'SCHEDULED' || c.status === 'PUBLISHED'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                      : c.status === 'SELECTED'
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400'
                        : c.status === 'REVIEWED'
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400'
                          : c.status === 'REJECTED' || c.status === 'FAILED'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                            : c.status === 'ARCHIVED'
                              ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'
                      }`}
                  >
                    {c.status.replace(/_/g, ' ')}
                  </span>

                  <div className="flex items-center gap-1">
                    {fullImageUrl && (
                      <a
                        href={fullImageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={`pin-${c.id}.png`}
                        className="p-1 rounded text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        title="Download 1000×1500 PNG"
                      >
                        <Download className="h-4 w-4" />
                      </a>
                    )}
                    <button
                      onClick={() => openInspectModal(c)}
                      className="p-1 rounded text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      title="Inspect & Edit Metadata"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* LIST VIEW */
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs divide-y divide-slate-100 dark:divide-slate-800">
          {creatives.map((c) => {
            const isSelected = selectedIds.includes(c.id);
            const fullImageUrl = getFullImageUrl(c.imageUrl);
            const cardImageUrl = getFullImageUrl(c.thumbnailUrl || c.imageUrl);

            return (
              <div
                key={c.id}
                className={`p-3 sm:p-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition ${isSelected ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''
                  }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    onClick={() => toggleSelect(c.id)}
                    className="p-1 text-slate-400 hover:text-blue-600 cursor-pointer"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4 text-blue-600" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>

                  <div
                    onClick={() => openInspectModal(c)}
                    className="h-16 w-11 rounded overflow-hidden bg-slate-100 shrink-0 cursor-pointer"
                  >
                    {cardImageUrl ? (
                      <img src={cardImageUrl} alt={c.title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-[9px] text-slate-400 font-bold">
                        PIN
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold text-blue-600 uppercase">
                        {c.campaign?.name}
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        Score: {c.qualityScore ?? 85}
                      </span>
                    </div>
                    <h3
                      onClick={() => openInspectModal(c)}
                      className="font-bold text-xs text-slate-900 dark:text-white truncate cursor-pointer hover:text-blue-600"
                    >
                      {c.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate max-w-xl">
                      {c.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${c.status === 'APPROVED' || c.status === 'SCHEDULED' || c.status === 'PUBLISHED'
                      ? 'bg-emerald-50 text-emerald-700'
                      : c.status === 'SELECTED'
                        ? 'bg-blue-50 text-blue-700'
                        : c.status === 'REVIEWED'
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                  >
                    {c.status.replace(/_/g, ' ')}
                  </span>

                  {fullImageUrl && (
                    <a
                      href={fullImageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={`pin-${c.id}.png`}
                      className="p-1.5 rounded text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Download PNG"
                    >
                      <Download className="h-4 w-4" />
                    </a>
                  )}

                  <button
                    onClick={() => openInspectModal(c)}
                    className="p-1.5 rounded text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Inspect & Edit"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Server-Side Pagination Bar */}
      {total > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <span className="text-xs text-slate-500">
            Showing {(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total} assets
          </span>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              disabled={page === 1}
              className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-800 dark:bg-slate-800 dark:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <span className="text-xs font-semibold px-2 text-slate-700 dark:text-slate-300">
              Page {page} of {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
              disabled={page >= totalPages}
              className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-800 dark:bg-slate-800 dark:text-white"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* INSPECT & EDIT MODAL */}
      {inspectCreative && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                  {inspectCreative.status.replace(/_/g, ' ')}
                </span>
                <span className="text-xs text-slate-500 font-mono">
                  ID: {inspectCreative.id.slice(0, 8)}...
                </span>
              </div>
              <button
                onClick={() => setInspectCreative(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column: 1000x1500 Preview Image */}
              <div className="space-y-3">
                <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 shadow-inner">
                  {inspectCreative.imageUrl ? (
                    <img
                      src={getFullImageUrl(inspectCreative.imageUrl) || inspectCreative.imageUrl}
                      alt={inspectCreative.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center text-xs text-slate-400 font-semibold">
                      1000×1500 PREVIEW
                    </div>
                  )}
                  {/* Safe Zone Overlay Guide */}
                  <div className="absolute inset-x-8 top-12 bottom-14 border border-dashed border-white/40 pointer-events-none rounded flex items-start justify-center pt-2">
                    <span className="text-[10px] bg-black/60 text-white px-2 py-0.5 rounded">
                      Safe Zone (1000 × 1500)
                    </span>
                  </div>
                </div>

                {inspectCreative.imageUrl && (
                  <a
                    href={getFullImageUrl(inspectCreative.imageUrl) || inspectCreative.imageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={`pin-${inspectCreative.id}.png`}
                    className="flex items-center justify-center gap-2 w-full py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold rounded-lg transition"
                  >
                    <Download className="h-4 w-4" />
                    Download 1000×1500 PNG
                  </a>
                )}
              </div>

              {/* Right Column: Metadata & Editing */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Creative Metadata & Quality
                  </h2>
                  <button
                    onClick={() => setIsEditing(!isEditing)}
                    className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-semibold"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    {isEditing ? 'Cancel Editing' : 'Edit Copy'}
                  </button>
                </div>

                {/* Edit or Display Form */}
                {isEditing ? (
                  <div className="space-y-3 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                        Pin Title
                      </label>
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full text-xs p-2 rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                        Pinterest Description
                      </label>
                      <textarea
                        rows={4}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="w-full text-xs p-2 rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                        Destination Outbound URL
                      </label>
                      <input
                        type="url"
                        value={editUrl}
                        onChange={(e) => setEditUrl(e.target.value)}
                        className="w-full text-xs p-2 rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                        Alt Text (Accessibility &amp; SEO)
                      </label>
                      <input
                        type="text"
                        placeholder="Describe image composition for screen readers..."
                        value={editAlt}
                        onChange={(e) => setEditAlt(e.target.value)}
                        className="w-full text-xs p-2 rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>

                    <button
                      onClick={handleSaveMetadata}
                      disabled={updateMutation.isPending}
                      className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition"
                    >
                      {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <span className="text-[11px] text-slate-400 font-semibold uppercase">Title</span>
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                        {inspectCreative.title}
                      </p>
                    </div>

                    <div>
                      <span className="text-[11px] text-slate-400 font-semibold uppercase">
                        Description
                      </span>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {inspectCreative.description}
                      </p>
                    </div>

                    <div>
                      <span className="text-[11px] text-slate-400 font-semibold uppercase">
                        Destination URL
                      </span>
                      <a
                        href={inspectCreative.destinationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-blue-600 hover:underline flex items-center gap-1 truncate"
                      >
                        {inspectCreative.destinationUrl}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </div>
                  </div>
                )}

                {/* Quality Gate Metrics & Hold Remediation */}
                {(inspectCreative.qualityCheck || inspectCreative.rejectionReason || (inspectCreative.mediaAssets?.length ?? 0) > 0) && (
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                    {inspectCreative.qualityCheck && (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            Quality Gate Breakdown
                          </span>
                          <span className="text-xs font-bold text-blue-600">
                            {inspectCreative.qualityCheck.totalScore} / 100
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                          <div>Relevance: {inspectCreative.qualityCheck.relevanceScore}/15</div>
                          <div>Accuracy: {inspectCreative.qualityCheck.accuracyScore}/15</div>
                          <div>Visual: {inspectCreative.qualityCheck.visualScore}/15</div>
                          <div>Copy: {inspectCreative.qualityCheck.copyScore}/15</div>
                          <div>Keyword: {inspectCreative.qualityCheck.keywordScore}/15</div>
                          <div>Technical: {inspectCreative.qualityCheck.technicalScore}/15</div>
                        </div>
                      </>
                    )}

                    {(inspectCreative.rejectionReason || (inspectCreative.qualityCheck?.hardFails?.length ?? 0) > 0) && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200 space-y-1">
                        {inspectCreative.rejectionReason && (
                          <p>
                            <strong>Hold / Remediation:</strong> {inspectCreative.rejectionReason}
                          </p>
                        )}
                        {(inspectCreative.qualityCheck?.hardFails?.length ?? 0) > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {inspectCreative.qualityCheck!.hardFails.map((flag) => (
                              <span key={flag} className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-mono text-[10px] dark:bg-rose-950 dark:text-rose-300">
                                {flag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {(inspectCreative.qualityCheck?.reasons?.length ?? 0) > 0 && (
                      <ul className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400 list-disc pl-4">
                        {inspectCreative.qualityCheck!.reasons.slice(0, 4).map((reason, idx) => (
                          <li key={idx}>{reason}</li>
                        ))}
                      </ul>
                    )}

                    {(() => {
                      const asset = inspectCreative.mediaAssets?.find((a) => a.publicUrl === inspectCreative.imageUrl) || inspectCreative.mediaAssets?.[0];
                      if (!asset) return null;
                      return (
                        <div className="text-[11px] pt-1 border-t border-slate-200 dark:border-slate-700 flex flex-col gap-0.5 text-slate-600 dark:text-slate-400">
                          <span>
                            <strong>Public Hosting State:</strong> {asset.hostingState.replace('_', ' ')} ({asset.width}×{asset.height})
                          </span>
                          {asset.hostingError && <span className="text-rose-600 dark:text-rose-400">{asset.hostingError}</span>}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Action Buttons for Review Desk */}
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                    Workflow Actions
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={async () => {
                        await reviewMutation.mutateAsync(inspectCreative.id);
                        setInspectCreative(null);
                      }}
                      className="py-1.5 px-3 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold"
                    >
                      Mark Reviewed
                    </button>
                    <button
                      onClick={async () => {
                        await selectMutation.mutateAsync(inspectCreative.id);
                        setInspectCreative(null);
                      }}
                      className="py-1.5 px-3 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold"
                    >
                      Select for Publishing
                    </button>
                    <button
                      onClick={async () => {
                        await approveMutation.mutateAsync(inspectCreative.id);
                        setInspectCreative(null);
                      }}
                      className="py-1.5 px-3 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold"
                    >
                      Approve
                    </button>
                    <button
                      onClick={async () => {
                        const reason = prompt('Rejection reason:');
                        if (reason !== null) {
                          await rejectMutation.mutateAsync({ id: inspectCreative.id, reason });
                          setInspectCreative(null);
                        }
                      }}
                      className="py-1.5 px-3 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold"
                    >
                      Reject
                    </button>
                    <button
                      onClick={async () => {
                        await regenerateMutation.mutateAsync(inspectCreative.id);
                        setInspectCreative(null);
                      }}
                      className="py-1.5 px-3 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 text-xs font-semibold flex items-center justify-center gap-1"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Regenerate
                    </button>
                    <button
                      onClick={async () => {
                        if (confirm('Archive this creative?')) {
                          await archiveMutation.mutateAsync(inspectCreative.id);
                          setInspectCreative(null);
                        }
                      }}
                      className="py-1.5 px-3 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-semibold flex items-center justify-center gap-1"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archive
                    </button>
                  </div>
                  {(inspectCreative.status === 'SELECTED' || inspectCreative.status === 'APPROVED') && (
                    <button
                      onClick={() => {
                        const targetId = inspectCreative.id;
                        setInspectCreative(null);
                        openScheduleModal([targetId]);
                      }}
                      className="w-full py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <Calendar className="h-4 w-4" />
                      Schedule Pin to Pinterest Board
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SCHEDULE TO PINTEREST MODAL */}
      {wpDeliveryTarget && (
        <WordPressDeliveryModal
          websiteId={wpDeliveryTarget.websiteId}
          campaignId={wpDeliveryTarget.campaignId}
          creativeIds={wpDeliveryTarget.creativeIds}
          onClose={() => setWpDeliveryTarget(null)}
          onDelivered={() => void refetch()}
        />
      )}
      {scheduleCreativeIds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="h-5 w-5 text-rose-600" />
                Schedule {scheduleCreativeIds.length} Pin(s) to Pinterest
              </h3>
              <button
                onClick={() => setScheduleCreativeIds(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {pinterestAccounts.length === 0 ? (
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs space-y-2">
                <p className="font-semibold">No Pinterest Account Connected</p>
                <p>Connect an authorized Pinterest account and sync boards before scheduling Pins.</p>
                <Link
                  href="/pinterest"
                  className="inline-block px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
                >
                  Connect Pinterest Account
                </Link>
              </div>
            ) : (
              <form onSubmit={handleScheduleSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Pinterest Account *
                  </label>
                  <select
                    required
                    value={scheduleAccountId}
                    onChange={(e) => {
                      const accId = e.target.value;
                      setScheduleAccountId(accId);
                      setScheduleBoardId('');
                      setConfirmRoute(false);
                    }}
                    className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="">Choose an account</option>
                    {pinterestAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id} disabled={acc.boardsStale || !['AUTHORIZED', 'SIMULATED'].includes(acc.connectionState ?? '')}>
                        @{acc.username} ({acc.boardsStale ? 'Sync boards first' : acc.connectionState})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Destination Board *
                  </label>
                  <select
                    required
                    value={scheduleBoardId}
                    onChange={(e) => { setScheduleBoardId(e.target.value); setConfirmRoute(false); }}
                    className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="">Choose a board</option>
                    {(pinterestAccounts.find((a) => a.id === scheduleAccountId)?.boards || []).map((board) => (
                      <option key={board.id} value={board.id}>
                        {board.name} ({board.privacy})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-lg border border-slate-200 p-3 space-y-2 dark:border-slate-700">
                  {Array.from(new Set(creatives.filter(c => scheduleCreativeIds.includes(c.id)).map(c =>
                    [c.campaign?.website?.domain, c.campaign?.niche?.name, c.campaign?.name].filter(Boolean).join(' / ')
                  ))).map(name => <p key={name} className="font-semibold">{name}</p>)}
                  <label className="flex gap-2 items-start">
                    <input type="checkbox" checked={confirmRoute}
                      disabled={!scheduleBoardId || !scheduleCreativeIds.every(id => creatives.some(c => c.id === id))}
                      onChange={e => setConfirmRoute(e.target.checked)} />
                    <span>Save this account and board for this campaign. Only the owner can add a route. Leave unchecked for a previously confirmed route.</span>
                  </label>
                </div>

                {scheduleCreativeIds.length === 1 && (
                  <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={schedulePublishNow}
                      onChange={(e) => setSchedulePublishNow(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Publish this Pin immediately
                  </label>)}
                <p className="text-sm">The first send uses your local time. Leave at least 30 minutes between Pins on one account and 24 hours between links to the same article across accounts. Campaign limits also apply.</p>

                {!schedulePublishNow && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                        First send (local time)
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={scheduleDateTime}
                        onChange={(e) => setScheduleDateTime(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                        Spacing (Minutes)
                      </label>
                      <input
                        type="number"
                        min={30}
                        max={10080}
                        value={scheduleIntervalMin}
                        onChange={(e) => setScheduleIntervalMin(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                      />
                    </div>
                  </div>
                )}

                {slots && !schedulePublishNow && (
                  <div className="rounded-lg border border-slate-200 p-3">
                    <p className="font-semibold mb-2">Review send order and local times</p>
                    <ol className="max-h-32 overflow-y-auto space-y-1">
                      {slots.map((slot, i) => (
                        <li key={slot.creativeId} className="flex justify-between gap-2">
                          <span className="truncate">{i + 1}. {creatives.find(c => c.id === slot.creativeId)?.title ?? slot.creativeId}</span>
                          <time className="shrink-0" dateTime={slot.scheduledFor}>{new Date(slot.scheduledFor).toLocaleString()}</time>
                        </li>
                      ))}
                    </ol>
                    <p className="mt-2">Availability is checked again when you confirm.</p>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setScheduleCreativeIds(null)}
                    className="px-4 py-2 rounded-lg border border-slate-200 font-semibold text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={previewBusy || schedulePinsMutation.isPending || !scheduleBoardId}
                    className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {previewBusy ? 'Checking slots...' : schedulePinsMutation.isPending ? 'Submitting...' : schedulePublishNow ? 'Publish Now' : slots ? 'Confirm Schedule' : 'Preview Schedule'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* CSV / RSS External Delivery Modal (No Pinterest API Key Required) */}
      {exportCreativeIds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Download className="h-5 w-5 text-indigo-600" />
                Export CSV / Schedule Site RSS ({exportCreativeIds.length} Selected)
              </h3>
              <button
                type="button"
                onClick={() => setExportCreativeIds(null)}
                className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Preview verified 1000×1500 HTTPS PNGs and export 8-column Pinterest Bulk CSV or schedule to a verified website RSS feed without calling Pinterest OAuth API.
            </p>
            <form onSubmit={handleExportSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Delivery Channel</label>
                  <select
                    value={exportChannel}
                    onChange={(e) => {
                      setExportChannel(e.target.value as 'CSV' | 'RSS');
                      setExportPreview(null);
                    }}
                    className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="CSV">Pinterest Bulk CSV (8 Columns)</option>
                    <option value="RSS">Verified Site RSS Feed</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Pinterest Board Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Garden Ideas"
                    value={exportBoardName}
                    onChange={(e) => {
                      setExportBoardName(e.target.value);
                      setExportPreview(null);
                    }}
                    className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">First Release Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={exportDateTime}
                    onChange={(e) => {
                      setExportDateTime(e.target.value);
                      setExportPreview(null);
                    }}
                    className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Spacing (Min 30m)</label>
                  <input
                    type="number"
                    min={30}
                    max={10080}
                    value={exportIntervalMin}
                    onChange={(e) => {
                      setExportIntervalMin(Number(e.target.value));
                      setExportPreview(null);
                    }}
                    className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                  />
                </div>
              </div>

              {exportPreview && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 dark:border-indigo-900 dark:bg-indigo-950/30 p-3 space-y-1.5">
                  <p className="font-semibold text-indigo-900 dark:text-indigo-200">
                    Preview Verified ({exportPreview.rows.length} rows, PNG dimensions &amp; HTTPS verified)
                  </p>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {exportPreview.rows.map((r, idx) => (
                      <div key={idx} className="flex justify-between gap-2 text-[11px]">
                        <span className="truncate">{idx + 1}. {r[0]}</span>
                        <span className="shrink-0 font-mono">{r[6]}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExportCreativeIds(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={exportBusy || !exportBoardName.trim()}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {exportBusy
                    ? 'Verifying PNGs...'
                    : exportPreview
                      ? `Confirm & ${exportChannel === 'CSV' ? 'Download CSV' : 'Release to RSS'}`
                      : 'Preview Exact Rows'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
