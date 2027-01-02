import { useEffect, useState } from 'react';
import { Image as ImageIcon, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  APPLIED_STATUSES,
  deleteCachedJdImagesForApplication,
  getCachedJdImagesForApplication,
} from '@/utils/jdImageCache';
import { formatBytes } from '@/utils';

interface CachedJdImagesCardProps {
  applicationId?: string;
  status?: string;
}

export function CachedJdImagesCard({ applicationId, status }: CachedJdImagesCardProps) {
  const [images, setImages] = useState<Array<{ file: File; url: string }>>([]);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!applicationId) return;
    let active = true;
    const createdUrls: string[] = [];

    if (status && APPLIED_STATUSES.has(status)) {
      // Auto-clean browser cache once application is already applied
      deleteCachedJdImagesForApplication(applicationId).catch(() => {});
      setImages([]);
      return;
    }

    getCachedJdImagesForApplication(applicationId).then((files) => {
      if (!active) return;
      const items = files.map((file) => {
        const url = URL.createObjectURL(file);
        createdUrls.push(url);
        return { file, url };
      });
      setImages(items);
    });

    return () => {
      active = false;
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [applicationId, status]);

  if (!applicationId || images.length === 0) return null;

  const handleClearNow = async () => {
    await deleteCachedJdImagesForApplication(applicationId);
    images.forEach((item) => URL.revokeObjectURL(item.url));
    setImages([]);
    setLightboxUrl(null);
    toast.success('JD image(s) removed from your browser.');
  };

  return (
    <>
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-primary" />
            <p className="text-xs font-semibold text-foreground">
              Saved JD screenshot{images.length > 1 ? 's' : ''} (stored in your browser)
            </p>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-primary">
              Auto-deletes after applying
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
            onClick={handleClearNow}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove
          </Button>
        </div>

        <div className="flex flex-wrap gap-3">
          {images.map(({ file, url }, idx) => (
            <button
              key={`${file.name}-${idx}`}
              type="button"
              onClick={() => setLightboxUrl(url)}
              className="group flex items-center gap-2.5 rounded-lg border border-border bg-background/60 p-1.5 pr-3 text-left transition-colors hover:border-primary"
              title="Click to preview image"
            >
              <img
                src={url}
                alt={file.name}
                className="h-12 w-12 rounded-md border border-border object-cover"
              />
              <div className="min-w-0 max-w-[160px]">
                <p className="truncate text-xs font-medium text-foreground">{file.name}</p>
                <p className="text-[11px] text-muted-foreground">{formatBytes(file.size)}</p>
              </div>
            </button>
          ))}
        </div>
      </Card>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-h-[90vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute -right-3 -top-3 flex h-8 w-8 items-center justify-center rounded-full bg-card text-foreground shadow-lg hover:bg-muted"
              aria-label="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightboxUrl}
              alt="JD screenshot preview"
              className="max-h-[85vh] w-auto rounded-lg border border-border bg-card object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </>
  );
}
