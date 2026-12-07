import { useRef, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { upload } from "@vercel/blob/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Upload } from "lucide-react";

export interface UploadedFileResult {
  successful: Array<{
    name: string;
    size: number;
    uploadURL: string;
  }>;
}

interface ObjectUploaderProps {
  maxNumberOfFiles?: number;
  maxFileSize?: number;
  onComplete?: (result: UploadedFileResult) => void;
  buttonClassName?: string;
  children: ReactNode;
}

/**
 * File upload button + modal backed by Vercel Blob client uploads.
 */
export function ObjectUploader({
  maxFileSize = 50485760,
  onComplete,
  buttonClassName,
  children,
}: ObjectUploaderProps) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > maxFileSize) {
      setError(`File exceeds maximum size of ${Math.round(maxFileSize / (1024 * 1024))}MB.`);
      return;
    }

    setError(null);
    setUploading(true);
    setProgress(0);

    try {
      const blob = await upload(file.name, file, {
        access: "public",
        handleUploadUrl: "/api/files/upload",
        onUploadProgress: ({ percentage }) => {
          setProgress(Math.round(percentage));
        },
      });

      onComplete?.({
        successful: [
          {
            name: file.name,
            size: file.size,
            uploadURL: blob.url,
          },
        ],
      });
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  };

  return (
    <div>
      <Button onClick={() => setOpen(true)} className={buttonClassName}>
        {children}
      </Button>

      <Dialog open={open} onOpenChange={(nextOpen) => !uploading && setOpen(nextOpen)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Upload File</DialogTitle>
            <DialogDescription>
              Select a file (up to {Math.round(maxFileSize / (1024 * 1024))}MB) to share.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <input
              ref={inputRef}
              type="file"
              disabled={uploading}
              onChange={handleFileChange}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="w-full h-28 border-dashed flex flex-col gap-2"
            >
              <Upload className="h-6 w-6" />
              <span>{uploading ? `Uploading... ${progress}%` : "Choose a file to upload"}</span>
            </Button>

            {uploading && <Progress value={progress} className="w-full" />}
            {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
