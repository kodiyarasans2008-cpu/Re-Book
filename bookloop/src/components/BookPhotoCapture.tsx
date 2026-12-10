import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { useToast } from '../context/ToastContext';

interface BookPhotoCaptureProps {
  newImages: string[];
  onChangeNewImages: (images: string[]) => void;
  existingImages?: Array<{ id: number; image_url: string }>;
  onRemoveExisting?: (id: number) => void;
  maxImages?: number;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

export function BookPhotoCapture({
  newImages,
  onChangeNewImages,
  existingImages = [],
  onRemoveExisting,
  maxImages = 5,
}: BookPhotoCaptureProps) {
  const { showToast } = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState('');

  const totalCount = existingImages.length + newImages.length;

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCamera = async (mode: 'environment' | 'user' = facingMode) => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera API is not supported in this browser. Use Upload from Gallery below.');
      return;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setCameraError(
        'Camera access was denied or no camera was detected. Please use the Upload from Gallery option.'
      );
      setCameraOpen(false);
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    if (totalCount >= maxImages) {
      showToast(`Maximum ${maxImages} photos allowed per book.`, 'error');
      return;
    }
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 960;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    onChangeNewImages([...newImages, dataUrl]);
    showToast('Photo captured from camera.', 'success');
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = maxImages - totalCount;
    if (remaining <= 0) {
      showToast(`Maximum ${maxImages} photos allowed per book.`, 'error');
      return;
    }

    const accepted: string[] = [];
    for (const file of files.slice(0, remaining)) {
      if (!ALLOWED_MIME.includes(file.type.toLowerCase())) {
        showToast(`${file.name}: Only JPEG, PNG, and WebP images are supported.`, 'error');
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        showToast(`${file.name}: Exceeds 5 MB file size limit.`, 'error');
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      accepted.push(dataUrl);
    }

    if (accepted.length > 0) {
      onChangeNewImages([...newImages, ...accepted]);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="block text-sm font-medium text-slate-800">
            Book Photos ({totalCount}/{maxImages})
          </span>
          <p className="text-xs text-slate-500">
            Capture live photos with your mobile/webcam or upload JPEG/PNG/WebP images (max 5 MB each).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={totalCount >= maxImages}
            onClick={() => startCamera(facingMode)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium disabled:opacity-50"
          >
            <Camera className="w-4 h-4" />
            <span>Open Camera</span>
          </button>

          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>Upload from Gallery</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={totalCount >= maxImages}
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {cameraError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          {cameraError}
        </div>
      )}

      {cameraOpen && (
        <div className="rounded-xl border border-slate-300 bg-slate-950 p-3 space-y-3">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full max-h-72 rounded-lg object-cover bg-black"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={capturePhoto}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Capture Photo
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  startCamera(next);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Switch Camera</span>
              </button>
            </div>
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close Camera</span>
            </button>
          </div>
        </div>
      )}

      {/* Preview Grid */}
      {(existingImages.length > 0 || newImages.length > 0) && (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
          {existingImages.map((img, idx) => (
            <div
              key={`ex-${img.id}`}
              className="relative aspect-[3/4] rounded-lg overflow-hidden border border-slate-200 bg-slate-50"
            >
              <img
                src={img.image_url}
                alt={`Uploaded book preview ${idx + 1}`}
                className="w-full h-full object-cover"
              />
              {onRemoveExisting && (
                <button
                  type="button"
                  onClick={() => onRemoveExisting(img.id)}
                  aria-label="Remove existing image"
                  className="absolute top-1.5 right-1.5 p-1 rounded-md bg-white/90 text-red-700 hover:bg-white shadow-sm"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}

          {newImages.map((dataUrl, idx) => (
            <div
              key={`new-${idx}`}
              className="relative aspect-[3/4] rounded-lg overflow-hidden border border-emerald-300 bg-slate-50"
            >
              <img
                src={dataUrl}
                alt={`Captured book preview ${idx + 1}`}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => onChangeNewImages(newImages.filter((_, i) => i !== idx))}
                aria-label="Remove captured photo"
                className="absolute top-1.5 right-1.5 p-1 rounded-md bg-white/90 text-red-700 hover:bg-white shadow-sm"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
