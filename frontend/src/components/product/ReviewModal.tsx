'use client';

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import {
  X,
  Star,
  CheckCircle,
  Camera,
  ThumbsUp,
  Upload,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Loader2,
  Play,
} from 'lucide-react';
import { CustomerReview, ReviewMediaItem } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, apiUrl } from '@/lib/api';
import {
  toPublicMediaUrl,
  optimizeCloudinaryImageUrl,
  optimizeCloudinaryVideoUrl,
} from '@/lib/cloudinaryUrl';

const MAX_PHOTOS = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

interface LocalPhotoSelection {
  id: string;
  file: File;
  previewUrl: string;
}

export interface ReviewSubmissionPayload {
  userName: string;
  userCity: string;
  rating: number;
  title: string;
  comment: string;
  media: ReviewMediaItem[];
}

export interface ReviewSubmissionResult {
  success: boolean;
  error?: string;
  message?: string;
}

interface ReviewModalProps {
  selectedReview: CustomerReview | null;
  initialMediaIndex?: number;
  onClose: () => void;
  onWriteReview?: boolean;
  onCloseWriteReview?: () => void;
  onSubmitReview?: (review: ReviewSubmissionPayload) => Promise<ReviewSubmissionResult>;
  productName?: string;
}

function uploadPhotoWithProgress(
  file: File,
  onProgress: (percent: number) => void
): Promise<ReviewMediaItem> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('photo', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl('/api/reviews/upload-photo'));
    xhr.withCredentials = true;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && data.photo?.url) {
          resolve(data.photo as ReviewMediaItem);
        } else {
          reject(new Error(data.error || `Failed to upload ${file.name}`));
        }
      } catch {
        reject(new Error(`Invalid server response uploading ${file.name}`));
      }
    };

    xhr.onerror = () => {
      reject(new Error(`Network error uploading ${file.name}`));
    };

    xhr.send(formData);
  });
}

export const ReviewModal: React.FC<ReviewModalProps> = ({
  selectedReview,
  initialMediaIndex = 0,
  onClose,
  onWriteReview,
  onCloseWriteReview,
  onSubmitReview,
  productName,
}) => {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Lightbox gallery index
  const [activeMediaIdx, setActiveMediaIdx] = useState(initialMediaIndex);

  useEffect(() => {
    setActiveMediaIdx(initialMediaIndex || 0);
  }, [selectedReview?.id, initialMediaIndex]);

  // Write Review Form State
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [authorCity, setAuthorCity] = useState('');
  const [selectedPhotos, setSelectedPhotos] = useState<LocalPhotoSelection[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [uploadProgressPct, setUploadProgressPct] = useState(0);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  // Pre-fill signed-in customer details cleanly
  useEffect(() => {
    if (onWriteReview && user) {
      setAuthorName((prev) => prev || user.name || '');
      setAuthorCity((prev) => prev || user.city || '');
    }
  }, [onWriteReview, user]);

  // Cleanup object URLs on unmount
  const photosRef = useRef<LocalPhotoSelection[]>([]);
  photosRef.current = selectedPhotos;
  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, []);

  const handleFilesAdded = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setPhotoError(null);

    const incoming = Array.from(fileList);
    const availableSlots = MAX_PHOTOS - selectedPhotos.length;

    if (availableSlots <= 0) {
      setPhotoError(`You can upload a maximum of ${MAX_PHOTOS} photos per review.`);
      return;
    }

    const errors: string[] = [];
    const accepted: LocalPhotoSelection[] = [];

    for (const file of incoming) {
      if (accepted.length >= availableSlots) {
        errors.push(`Maximum of ${MAX_PHOTOS} photos per review reached.`);
        break;
      }

      const validType =
        ALLOWED_MIME_TYPES.has(file.type.toLowerCase()) || ALLOWED_EXTENSIONS.test(file.name);
      if (!validType) {
        errors.push(`"${file.name}" is not a supported format (use JPG, JPEG, PNG, or WebP).`);
        continue;
      }

      if (file.size > MAX_FILE_BYTES) {
        errors.push(`"${file.name}" exceeds the 5MB size limit.`);
        continue;
      }

      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (accepted.length > 0) {
      setSelectedPhotos((prev) => [...prev, ...accepted]);
    }
    if (errors.length > 0) {
      setPhotoError(errors[0]);
    }
  };

  const removeSelectedPhoto = (id: string) => {
    setPhotoError(null);
    setSelectedPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  // ==========================================
  // REVIEW MEDIA LIGHTBOX
  // ==========================================
  if (selectedReview) {
    const mediaList = selectedReview.media || [];
    const safeIdx = mediaList.length > 0 ? Math.min(activeMediaIdx, mediaList.length - 1) : 0;
    const mediaItem = mediaList.length > 0 ? mediaList[safeIdx] : null;

    return (
      <div
        data-lenis-prevent
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-3xl bg-canvas-card border border-line rounded-lg shadow-lift overflow-hidden z-10 my-4 max-h-[90vh] flex flex-col md:grid md:grid-cols-12"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 right-3 z-20 p-2 text-ink-muted hover:text-ink rounded-full bg-canvas/90 shadow-xs"
            aria-label="Close review modal"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Media viewer */}
          <div className="md:col-span-7 relative bg-black flex flex-col justify-between min-h-[280px] sm:min-h-[380px]">
            <div className="relative flex-1 flex items-center justify-center min-h-[260px] sm:min-h-[340px]">
              {mediaItem?.type === 'video' ? (
                <video
                  src={optimizeCloudinaryVideoUrl(mediaItem.url)}
                  poster={mediaItem.thumbnailUrl ? optimizeCloudinaryImageUrl(mediaItem.thumbnailUrl, 960) : undefined}
                  controls
                  autoPlay
                  className="w-full max-h-[65vh] object-contain"
                />
              ) : mediaItem?.url ? (
                <img
                  src={optimizeCloudinaryImageUrl(mediaItem.url, 1280)}
                  alt={mediaItem.caption || selectedReview.title}
                  className="w-full max-h-[65vh] object-contain"
                />
              ) : (
                <div className="p-8 text-center text-white/60">
                  <Camera className="w-10 h-10 mx-auto mb-2 opacity-50" />
                  <p className="text-xs">Customer Review</p>
                </div>
              )}

              {mediaList.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveMediaIdx((prev) => (prev - 1 + mediaList.length) % mediaList.length)
                    }
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white"
                    aria-label="Previous photo"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMediaIdx((prev) => (prev + 1) % mediaList.length)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white"
                    aria-label="Next photo"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>

            {mediaList.length > 1 && (
              <div className="flex items-center gap-2 p-2.5 bg-black/85 border-t border-white/10 overflow-x-auto">
                {mediaList.map((item, idx) => (
                  <button
                    key={`${item.url}-${idx}`}
                    type="button"
                    onClick={() => setActiveMediaIdx(idx)}
                    className={`relative w-12 h-12 rounded overflow-hidden border-2 shrink-0 transition-opacity ${
                      idx === safeIdx ? 'border-white opacity-100' : 'border-transparent opacity-60 hover:opacity-90'
                    }`}
                  >
                    {item.type === 'video' ? (
                      <div className="w-full h-full bg-neutral-800 flex items-center justify-center text-white">
                        <Play className="w-4 h-4" />
                      </div>
                    ) : (
                      <Image
                        src={toPublicMediaUrl(item.url)}
                        alt={`Thumbnail ${idx + 1}`}
                        fill
                        sizes="48px"
                        className="object-cover"
                      />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Content side */}
          <div className="md:col-span-5 p-5 sm:p-6 flex flex-col justify-between space-y-4 overflow-y-auto">
            <div>
              <div className="flex items-center gap-2 mb-2 pr-6">
                <div className="flex">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-4 h-4 ${
                        s <= selectedReview.rating ? 'fill-black text-black' : 'text-line'
                      }`}
                    />
                  ))}
                </div>
                <span className="text-xs text-ink-muted">{selectedReview.date}</span>
              </div>

              <h3 className="text-sm font-bold text-ink">{selectedReview.title}</h3>
              <p className="text-xs text-ink-secondary mt-2 leading-relaxed">
                &ldquo;{selectedReview.comment}&rdquo;
              </p>

              {mediaItem?.caption && (
                <p className="text-[11px] text-ink-muted mt-2.5">{mediaItem.caption}</p>
              )}
            </div>

            <div className="pt-4 border-t border-line">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-ink flex items-center gap-1.5 flex-wrap">
                    {selectedReview.userName}
                    {selectedReview.verifiedPurchase && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-normal">
                        <CheckCircle className="w-3 h-3 text-emerald-600" />
                        Verified Buyer
                      </span>
                    )}
                  </p>
                  {selectedReview.userCity && (
                    <p className="text-[11px] text-ink-muted">{selectedReview.userCity}</p>
                  )}
                </div>

                {typeof selectedReview.helpfulCount === 'number' && selectedReview.helpfulCount > 0 && (
                  <div className="flex items-center gap-1 text-xs text-ink-muted shrink-0">
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span>{selectedReview.helpfulCount} helpful</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // WRITE REVIEW MODAL
  // ==========================================
  if (onWriteReview) {
    const handleFormSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (isSubmitting) return;

      setSubmitError(null);
      setPhotoError(null);

      const cleanTitle = title.trim();
      const cleanComment = comment.trim();
      const cleanName = authorName.trim();

      if (cleanName.length < 2) {
        setSubmitError('Please enter your name (at least 2 characters).');
        return;
      }
      if (cleanTitle.length < 2) {
        setSubmitError('Please enter a review headline (at least 2 characters).');
        return;
      }
      if (cleanComment.length < 5) {
        setSubmitError('Please write a brief review (at least 5 characters).');
        return;
      }

      setIsSubmitting(true);
      const uploadedMedia: ReviewMediaItem[] = [];

      try {
        // Upload selected photos sequentially to Cloudinary via backend with live progress
        for (let i = 0; i < selectedPhotos.length; i++) {
          const item = selectedPhotos[i];
          setUploadProgressText(`Uploading photo ${i + 1} of ${selectedPhotos.length}...`);
          const photoMeta = await uploadPhotoWithProgress(item.file, (filePct) => {
            const overall = Math.round(((i + filePct / 100) / selectedPhotos.length) * 100);
            setUploadProgressPct(overall);
          });
          uploadedMedia.push(photoMeta);
        }

        setUploadProgressText('Submitting review...');
        setUploadProgressPct(100);

        if (onSubmitReview) {
          const result = await onSubmitReview({
            userName: cleanName,
            userCity: authorCity.trim() || 'India',
            rating,
            title: cleanTitle,
            comment: cleanComment,
            media: uploadedMedia,
          });

          if (!result.success) {
            throw new Error(result.error || 'Failed to submit review. Please try again.');
          }

          setSubmittedMessage(
            result.message ||
              'Thank you for your review! Your review has been published on the product page.'
          );
        }

        // Cleanup local blob previews cleanly
        selectedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
        setSelectedPhotos([]);
      } catch (err: any) {
        // Roll back any orphaned Cloudinary review uploads created during this failed attempt
        const publicIds = uploadedMedia
          .map((m) => m.publicId)
          .filter((pid): pid is string => Boolean(pid));
        if (publicIds.length > 0) {
          apiFetch('/api/reviews/cleanup-photos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ publicIds }),
          }).catch(() => {});
        }
        setSubmitError(err.message || 'Unable to submit review right now.');
      } finally {
        setIsSubmitting(false);
        setUploadProgressText('');
        setUploadProgressPct(0);
      }
    };

    return (
      <div data-lenis-prevent className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
        <div data-lenis-prevent className="relative w-full max-w-lg bg-canvas-card border border-line rounded-lg shadow-lift p-5 sm:p-6 z-10 max-h-[92vh] overflow-y-auto">
          <button
            type="button"
            onClick={onCloseWriteReview}
            disabled={isSubmitting}
            className="absolute top-4 right-4 p-2 text-ink-muted hover:text-ink disabled:opacity-40"
            aria-label="Close form"
          >
            <X className="w-5 h-5" />
          </button>

          {submittedMessage ? (
            <div className="text-center py-10 px-2 space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-ink">Thank you for your review!</h3>
              <p className="text-xs text-ink-muted leading-relaxed max-w-sm mx-auto">
                {submittedMessage}
              </p>
              <button
                type="button"
                onClick={onCloseWriteReview}
                className="mt-3 inline-flex items-center justify-center px-5 py-2.5 rounded bg-ink text-white text-xs font-medium hover:bg-ink-secondary transition-colors"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <h3 className="text-base font-bold text-ink">Write a Customer Review</h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Sharing your experience for {productName || 'Zimor Bag'}
                </p>
              </div>

              {submitError && (
                <div className="flex items-start gap-2 p-3 rounded border border-red-200 bg-red-50 text-red-700 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Star Rating Selector */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Overall Rating *
                </label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => setRating(star)}
                      className="p-1 hover:scale-110 transition-transform"
                      aria-label={`${star} star rating`}
                    >
                      <Star
                        className={`w-6 h-6 ${
                          star <= (hoverRating || rating) ? 'fill-black text-black' : 'text-line'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="text-xs font-semibold text-ink ml-2">
                    {rating} out of 5 stars
                  </span>
                </div>
              </div>

              {/* Headline & Review */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Review Headline *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    placeholder="e.g. Superior craftsmanship & everyday utility"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full text-xs p-2.5 border border-line bg-canvas rounded focus:outline-none focus:border-black"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Your Review *
                  </label>
                  <textarea
                    rows={4}
                    required
                    maxLength={2000}
                    placeholder="Share how it fits your daily carry, stitching quality, capacity, and styling..."
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    className="w-full text-xs p-2.5 border border-line bg-canvas rounded focus:outline-none focus:border-black"
                  />
                </div>
              </div>

              {/* Real Multi-Photo Upload Interface */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-ink">
                    Add Product Photos (Optional)
                  </label>
                  <span className="text-[11px] text-ink-muted">
                    {selectedPhotos.length} / {MAX_PHOTOS}
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    handleFilesAdded(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                {selectedPhotos.length < MAX_PHOTOS && (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleFilesAdded(e.dataTransfer.files);
                    }}
                    className="border border-dashed border-line hover:border-black rounded-lg p-4 text-center cursor-pointer transition-colors bg-canvas/50"
                  >
                    <Upload className="w-5 h-5 mx-auto mb-1.5 text-ink-muted" />
                    <p className="text-xs font-medium text-ink">
                      Click to choose photos or drag and drop
                    </p>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      JPG, JPEG, PNG or WebP · Max {MAX_PHOTOS} photos · Up to 5MB each
                    </p>
                  </div>
                )}

                {photoError && (
                  <p className="text-[11px] text-red-600 mt-1.5 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{photoError}</span>
                  </p>
                )}

                {selectedPhotos.length > 0 && (
                  <div className="grid grid-cols-5 gap-2 mt-3">
                    {selectedPhotos.map((photo) => (
                      <div
                        key={photo.id}
                        className="relative aspect-square rounded-md overflow-hidden border border-line bg-canvas"
                      >
                        <img
                          src={photo.previewUrl}
                          alt={photo.file.name}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => removeSelectedPhoto(photo.id)}
                          aria-label={`Remove ${photo.file.name}`}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-black disabled:opacity-40"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Author details */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Radhika Sen"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    className="w-full text-xs p-2.5 border border-line bg-canvas rounded focus:outline-none focus:border-black"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    City (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Mumbai"
                    value={authorCity}
                    onChange={(e) => setAuthorCity(e.target.value)}
                    className="w-full text-xs p-2.5 border border-line bg-canvas rounded focus:outline-none focus:border-black"
                  />
                </div>
              </div>

              {isSubmitting && uploadProgressText && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-ink-muted">
                    <span>{uploadProgressText}</span>
                    <span>{uploadProgressPct}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-line/40 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-black transition-all duration-200"
                      style={{ width: `${uploadProgressPct}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-ink hover:bg-ink-secondary text-white font-primary font-medium text-sm tracking-normal py-3 rounded transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isSubmitting ? 'Submitting Review...' : 'Submit Review'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return null;
};

export default ReviewModal;
