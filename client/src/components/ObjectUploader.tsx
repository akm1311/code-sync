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

const DIRECT_UPLOAD_MAX_BYTES = 4 * 1024 * 1024; // 4MB (fits within Vercel serverless body limit)

export interface UploadedFileResult {
  successful: Array<{
    name: string;
    size: number;
    uploadURL: string;
    alreadySaved?: boolean;
  }>;
}

interface ObjectUploaderProps {
  maxNumberOfFiles?: number;
  maxFileSize?: number;
  onComplete?: (result: UploadedFileResult) => void;
  buttonClassName?: string;
  children: ReactNode;
}

function uploadDirect(
  file: File,
  onProgress: (percentage: number) => void,
): Promise<{ objectPath: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/files/direct");
    xhr.setRequestHeader("x-filename", encodeURIComponent(file.name));
    xhr.setRequestHeader("content-type", file.type || "application/octet-stream");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error("Invalid server response"));
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText);
          reject(new Error(err.message || `Upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      }
    };

    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(file);
  });
}

/**
 * File upload button + modal backed by Vercel Blob.
 * Uses direct server upload for files <= 4MB and Vercel Blob client upload for larger files.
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
      if (file.size <= DIRECT_UPLOAD_MAX_BYTES) {
        const saved = await uploadDirect(file, setProgress);
        onComplete?.({
          successful: [
            {
              name: file.name,
              size: file.size,
              uploadURL: saved.objectPath,
              alreadySaved: true,
            },
          ],
        });
      } else {
        const blob = await upload(file.name, file, {
          access: "private",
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
      }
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
