import express, { type Express } from "express";
import { createServer, type Server } from "http";
import { Readable } from "stream";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { del, get, put } from "@vercel/blob";
import { storage } from "./storage.js";
import { updateSharedCodeSchema, insertSharedFileSchema } from "../shared/schema.js";

export async function registerRoutes(app: Express): Promise<Server> {
  // Get shared code
  app.get("/api/code", async (req, res) => {
    try {
      const code = await storage.getSharedCode();
      if (!code) {
        // Create initial empty code if none exists
        const newCode = await storage.createSharedCode({
          content: "",
          language: "text"
        });
        res.json(newCode);
      } else {
        res.json(code);
      }
    } catch (error) {
      console.error("Error fetching shared code:", error);
      res.status(500).json({ message: "Failed to fetch shared code" });
    }
  });

  // Update shared code
  app.put("/api/code", async (req, res) => {
    try {
      const validatedData = updateSharedCodeSchema.parse(req.body);
      const updatedCode = await storage.updateSharedCode(validatedData);
      res.json(updatedCode);
    } catch (error) {
      console.error("Error updating shared code:", error);
      if (error instanceof Error && error.name === "ZodError") {
        res.status(400).json({ message: "Invalid request data" });
      } else {
        res.status(500).json({ message: "Failed to update shared code" });
      }
    }
  });

  // Get shared files
  app.get("/api/files", async (req, res) => {
    try {
      const files = await storage.getSharedFiles();
      res.json(files);
    } catch (error) {
      console.error("Error fetching shared files:", error);
      res.status(500).json({ message: "Failed to fetch shared files" });
    }
  });

  // Upload file - Vercel Blob client upload token & completion handler
  app.post("/api/files/upload", async (req, res) => {
    try {
      const body = req.body as HandleUploadBody;
      const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
      const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
      const url = `${protocol}://${host}${req.originalUrl}`;

      const jsonResponse = await handleUpload({
        body,
        request: new Request(url, {
          method: req.method,
          headers: new Headers(req.headers as Record<string, string>),
        }),
        onBeforeGenerateToken: async () => ({
          maximumSizeInBytes: 50 * 1024 * 1024, // 50MB
          addRandomSuffix: true,
        }),
        onUploadCompleted: async () => {
          // Metadata is persisted via POST /api/files from the client
        },
      });

      res.json(jsonResponse);
    } catch (error) {
      console.error("Error handling file upload:", error);
      res.status(400).json({
        message: error instanceof Error ? error.message : "Failed to handle upload",
      });
    }
  });

  // Direct server-side upload for files up to 4MB (avoids client-to-vercel.com CORS/webhook stalls)
  app.post(
    "/api/files/direct",
    express.raw({ type: "*/*", limit: "4.5mb" }),
    async (req, res) => {
      try {
        const rawFilename = req.headers["x-filename"];
        const filename =
          typeof rawFilename === "string" && rawFilename.length > 0
            ? decodeURIComponent(rawFilename)
            : "uploaded-file";
        const body = req.body as Buffer;

        if (!Buffer.isBuffer(body) || body.length === 0) {
          return res.status(400).json({ message: "File body is required" });
        }

        const blob = await put(filename, body, {
          access: "private",
          addRandomSuffix: true,
          contentType:
            typeof req.headers["content-type"] === "string"
              ? req.headers["content-type"]
              : "application/octet-stream",
        });

        const validatedData = insertSharedFileSchema.parse({
          filename,
          objectPath: blob.url,
          fileSize: body.length.toString(),
        });

        const savedFile = await storage.createSharedFile(validatedData);
        res.json(savedFile);
      } catch (error) {
        console.error("Error in direct file upload:", error);
        res.status(500).json({
          message:
            error instanceof Error ? error.message : "Failed to upload file",
        });
      }
    },
  );

  // Save file metadata after upload
  app.post("/api/files", async (req, res) => {
    try {
      if (!req.body.fileURL || !req.body.filename || req.body.fileSize === undefined) {
        return res.status(400).json({ error: "fileURL, filename, and fileSize are required" });
      }

      const validatedData = insertSharedFileSchema.parse({
        filename: req.body.filename,
        objectPath: req.body.fileURL,
        fileSize: req.body.fileSize.toString(),
      });

      const savedFile = await storage.createSharedFile(validatedData);
      res.json(savedFile);
    } catch (error) {
      console.error("Error saving file metadata:", error);
      res.status(500).json({ message: "Failed to save file" });
    }
  });

  // Download shared file (proxies private Vercel Blob)
  app.get("/api/files/:id/download", async (req, res) => {
    try {
      const existingFile = await storage.getSharedFile(req.params.id);
      if (!existingFile) {
        return res.status(404).json({ message: "File not found" });
      }

      const result = await get(existingFile.objectPath, { access: "private" });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return res.status(404).json({ message: "Blob not found" });
      }

      res.setHeader(
        "Content-Type",
        result.blob.contentType || "application/octet-stream",
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${encodeURIComponent(existingFile.filename)}"`,
      );
      if (result.blob.size) {
        res.setHeader("Content-Length", result.blob.size.toString());
      }

      Readable.fromWeb(result.stream as any).pipe(res);
    } catch (error) {
      console.error("Error downloading file:", error);
      if (!res.headersSent) {
        res.status(500).json({ message: "Failed to download file" });
      }
    }
  });

  // Delete shared file
  app.delete("/api/files/:id", async (req, res) => {
    try {
      const existingFile = await storage.getSharedFile(req.params.id);
      if (existingFile?.objectPath.startsWith("http") && process.env.BLOB_READ_WRITE_TOKEN) {
        try {
          await del(existingFile.objectPath);
        } catch (blobError) {
          console.error("Error deleting blob:", blobError);
        }
      }

      const deleted = await storage.deleteSharedFile(req.params.id);
      if (deleted) {
        res.json({ message: "File deleted successfully" });
      } else {
        res.status(404).json({ message: "File not found" });
      }
    } catch (error) {
      console.error("Error deleting file:", error);
      res.status(500).json({ message: "Failed to delete file" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
