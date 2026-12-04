'use client';

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { apiFetch } from '@/lib/api';
import { uploadAndRegisterMedia } from '@/lib/cloudinaryDirectUpload';
import { getMediaVaultSpecForFolder } from '@/lib/adminMediaSpecs';
import { prepareImageForUpload } from '@/lib/imageUploadOptimizer';
import { validateMp4File } from '@/lib/mp4Validation';
import { AdminUploadGuidelines } from '@/components/admin/AdminUploadGuidelines';
import {
  Upload,
  Folder,
  Image as ImageIcon,
  Video,
  Copy,
  Trash2,
  Check,
  Search,
  ExternalLink,
  X,
  Server,
} from 'lucide-react';
import { MediaItem } from '@/types';
import { useAdminTheme } from '@/context/AdminThemeContext';

const FOLDERS = [
  'zimor/products',
  'zimor/products/gallery',
  'zimor/products/variants',
  'zimor/homepage/hero',
  'zimor/homepage/lifestyle',
  'zimor/about',
  'zimor/banners',
  'zimor/videos',
  'zimor/reels',
];

export default function AdminMediaPage() {
  const { isDark } = useAdminTheme();
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFolder, setSelectedFolder] = useState<string>('zimor/products');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cardBg = isDark
    ? 'bg-[#24211F] border-[#36312C]'
    : 'bg-[#FFFFFF] border-[#E5DFD7] shadow-xs';

  const mediaAbortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [deletingPublicId, setDeletingPublicId] = useState<string | null>(null);

  useEffect(() => {
    fetchMedia();
    return () => {
      mediaAbortRef.current?.abort();
    };
  }, [selectedFolder]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const fetchMedia = async () => {
    mediaAbortRef.current?.abort();
    const controller = new AbortController();
    mediaAbortRef.current = controller;

    setLoading(true);
    try {
      const res = await apiFetch(`/api/media?folder=${encodeURIComponent(selectedFolder)}`, {
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load media library');
      }
      if (data.media) {
        setMediaList(data.media);
      }
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === 'AbortError') return;
      console.error('Failed to fetch media:', err);
      setMessage({ type: 'error', text: err?.message || 'Unable to load media assets.' });
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    setUploadProgress(0);
    setMessage(null);

    try {
      const rawFile = files[0];
      const isVideo = rawFile.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(rawFile.name);
      const spec = getMediaVaultSpecForFolder(selectedFolder);

      let uploadFile = rawFile;
      if (selectedFolder === 'zimor/videos') {
        const mp4Check = await validateMp4File(rawFile);
        if (!mp4Check.valid) {
          throw new Error(mp4Check.error || 'Only MP4 (.mp4) videos are allowed in zimor/videos.');
        }
      } else if (!isVideo) {
        const prepared = await prepareImageForUpload(rawFile, spec, {
          strictWebpOnly: selectedFolder === 'zimor/about',
        });
        uploadFile = prepared.file;
      }

      // Direct browser-to-Cloudinary upload bypassing Vercel body limits
      const uploaded = await uploadAndRegisterMedia(uploadFile, {
        folder: selectedFolder,
        resourceType: isVideo ? 'video' : 'image',
        allowedFormats:
          selectedFolder === 'zimor/videos'
            ? ['mp4']
            : selectedFolder === 'zimor/about'
              ? ['webp']
              : undefined,
        onProgress: (percent) => setUploadProgress(percent),
      });

      if (uploaded.secureUrl) {
        setMessage({ type: 'success', text: `Media asset "${rawFile.name}" uploaded successfully.` });
        fetchMedia();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Error uploading file.' });
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteMedia = async (publicId: string) => {
    if (deletingPublicId) return;
    if (!confirm('Are you sure you want to delete this media asset?')) return;
    setDeletingPublicId(publicId);
    try {
      const res = await apiFetch(`/api/media?publicId=${encodeURIComponent(publicId)}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        setMessage({ type: 'success', text: 'Media asset deleted.' });
        fetchMedia();
      } else {
        const errData = await res.json().catch(() => ({}));
        setMessage({ type: 'error', text: errData.error || 'Failed to delete asset.' });
      }
    } catch {
      setMessage({ type: 'error', text: 'Error deleting asset.' });
    } finally {
      setDeletingPublicId(null);
    }
  };

  const handleCopy = (url: string, id: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => {
          setCopiedId(id);
          if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
          copyTimerRef.current = setTimeout(() => setCopiedId(null), 2000);
        })
        .catch(() => {});
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Media Asset Vault</h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-[#B4B4B4]' : 'text-[#5A534E]'}`}>
            Media library for products, banners, and campaign assets.
          </p>
        </div>
        <div>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept="image/*,video/*"
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#5146E5] hover:bg-[#4338CA] text-[#F7F5F2] text-xs font-semibold uppercase tracking-wider rounded shadow-xs transition-colors"
          >
            <Upload className="w-4 h-4" />
            <span>
              {uploading
                ? uploadProgress !== null
                  ? `Uploading ${uploadProgress}%...`
                  : 'Uploading...'
                : 'Upload Asset'}
            </span>
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`p-3 rounded text-xs flex items-center justify-between border ${message.type === 'success'
            ? 'bg-[#2E7D5A]/15 border-[#2E7D5A]/30 text-[#2E7D5A] dark:text-[#52B788]'
            : 'bg-[#B9382C]/15 border-[#B9382C]/30 text-[#B9382C] dark:text-[#F28B82]'
            }`}
        >
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <AdminUploadGuidelines spec={getMediaVaultSpecForFolder(selectedFolder)} compact />

      {/* Cloudinary Folder Structure Navigation */}
      <div className={`p-4 rounded-lg border ${cardBg}`}>
        <p className={`text-[10px] uppercase tracking-wider font-semibold mb-3 flex items-center gap-1.5 ${isDark ? 'text-[#8A837C]' : 'text-[#8C837A]'
          }`}>
          <Folder className="w-3.5 h-3.5 text-[#5146E5]" />
          <span>Media Folders</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {FOLDERS.map((folder) => {
            const isActive = selectedFolder === folder;
            return (
              <button
                key={folder}
                onClick={() => setSelectedFolder(folder)}
                className={`px-3 py-1.5 rounded text-xs font-mono transition-colors border ${isActive
                  ? 'bg-[#5146E5] text-[#F7F5F2] border-[#5146E5] font-medium shadow-xs'
                  : isDark
                    ? 'bg-[#1E1C1A] text-[#B4B4B4] border-[#36312C] hover:border-[#5146E5]'
                    : 'bg-[#FAF7F2] text-[#5A534E] border-[#E5DFD7] hover:border-[#5146E5]'
                  }`}
              >
                {folder}/
              </button>
            );
          })}
        </div>
      </div>

      {/* Media Grid */}
      <div className={`rounded-lg p-5 border ${cardBg}`}>
        <div className="flex items-center justify-between mb-4">
          <span className={`text-xs ${isDark ? 'text-[#B4B4B4]' : 'text-[#5A534E]'}`}>
            Current Directory: <span className="font-mono text-[#5146E5] dark:text-[#818CF8]">{selectedFolder}/</span> ({mediaList.length} items)
          </span>
        </div>

        {loading ? (
          <div className={`p-12 text-center text-xs ${isDark ? 'text-[#8A837C]' : 'text-[#8C837A]'}`}>Loading media library...</div>
        ) : mediaList.length === 0 ? (
          <div className={`p-16 text-center text-xs space-y-2 ${isDark ? 'text-[#8A837C]' : 'text-[#8C837A]'}`}>
            <ImageIcon className="w-8 h-8 text-[#5146E5] mx-auto mb-2 opacity-60" />
            <p>No media found in {selectedFolder}/</p>
            <p className="opacity-70">Click &ldquo;Upload Asset&rdquo; above to add images or reels.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {mediaList.map((item) => (
              <div
                key={item.id}
                className={`group rounded overflow-hidden flex flex-col justify-between border transition-all ${isDark
                  ? 'bg-[#1E1C1A] border-[#36312C] hover:border-[#5146E5]'
                  : 'bg-[#FAF7F2] border-[#E5DFD7] hover:border-[#5146E5]'
                  }`}
              >
                <div className="relative aspect-square w-full overflow-hidden flex items-center justify-center bg-black/10">
                  {(item.mimeType || '').startsWith('video') ? (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[#5146E5]">
                      <Video className="w-8 h-8 mb-1" />
                      <span className="text-[10px] uppercase font-mono">
                        {(item.mimeType || 'video/mp4').split('/')[1] || 'MP4'}
                      </span>
                    </div>
                  ) : (
                    <Image
                      src={item.url}
                      alt={item.alt || item.filename}
                      fill
                      sizes="200px"
                      className="object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  )}
                </div>

                <div className="p-2.5 space-y-1.5">
                  <p className={`text-[11px] font-mono truncate ${isDark ? 'text-[#E8E1DA]' : 'text-[#24211F]'}`} title={item.filename}>
                    {item.filename}
                  </p>
                  <p className={`text-[10px] ${isDark ? 'text-[#8A837C]' : 'text-[#8C837A]'}`}>
                    {item.mimeType} {item.width ? `• ${item.width}×${item.height}` : ''}
                  </p>

                  <div className={`flex items-center justify-between pt-1 border-t ${isDark ? 'border-[#36312C]' : 'border-[#E5DFD7]'
                    }`}>
                    <button
                      onClick={() => handleCopy(item.url, item.id)}
                      className={`p-1 inline-flex items-center gap-1 text-[10px] transition-colors ${isDark ? 'text-[#B4B4B4] hover:text-[#E8E1DA]' : 'text-[#5A534E] hover:text-[#24211F]'
                        }`}
                      title="Copy URL"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="w-3 h-3 text-[#2E7D5A] dark:text-[#52B788]" />
                          <span className="text-[#2E7D5A] dark:text-[#52B788]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => handleDeleteMedia(item.id)}
                      className={`p-1 transition-colors ${isDark ? 'text-[#8A837C] hover:text-[#B9382C]' : 'text-[#8C837A] hover:text-[#B9382C]'}`}
                      title="Delete Asset"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
