import { randomUUID } from "crypto";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { desc, eq } from "drizzle-orm";
import {
  users,
  sharedCode,
  sharedFiles,
  type User,
  type InsertUser,
  type SharedCode,
  type SharedFile,
  type InsertSharedCode,
  type UpdateSharedCode,
  type InsertSharedFile,
} from "../shared/schema.js";

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(insertUser: InsertUser): Promise<User>;

  getSharedCode(): Promise<SharedCode | undefined>;
  updateSharedCode(data: UpdateSharedCode): Promise<SharedCode | undefined>;
  createSharedCode(data: InsertSharedCode): Promise<SharedCode>;

  getSharedFiles(): Promise<SharedFile[]>;
  getSharedFile(id: string): Promise<SharedFile | undefined>;
  createSharedFile(data: InsertSharedFile): Promise<SharedFile>;
  deleteSharedFile(id: string): Promise<boolean>;
}

export class MemStorage implements IStorage {
  private users: Map<string, User>;
  private sharedCodeData: SharedCode | null;
  private sharedFiles: Map<string, SharedFile>;

  constructor() {
    this.users = new Map();
    this.sharedCodeData = null;
    this.sharedFiles = new Map();
  }

  async getUser(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = randomUUID();
    const user: User = { ...insertUser, id };
    this.users.set(id, user);
    return user;
  }

  async getSharedCode(): Promise<SharedCode | undefined> {
    // Return existing data or undefined (starts empty on server restart)
    return this.sharedCodeData ?? undefined;
  }

  async updateSharedCode(data: UpdateSharedCode): Promise<SharedCode | undefined> {
    const now = new Date();
    
    if (this.sharedCodeData) {
      this.sharedCodeData.content = data.content ?? this.sharedCodeData.content;
      this.sharedCodeData.language = data.language ?? this.sharedCodeData.language;
      this.sharedCodeData.updatedAt = now;
    } else {
      this.sharedCodeData = {
        id: "default",
        content: data.content || "",
        language: data.language || "text",
        updatedAt: now,
      };
    }
    
    return this.sharedCodeData;
  }

  async createSharedCode(data: InsertSharedCode): Promise<SharedCode> {
    const id = randomUUID();
    const now = new Date();
    
    const sharedCode: SharedCode = {
      id,
      content: data.content ?? "",
      language: data.language ?? "text",
      updatedAt: now,
    };
    
    this.sharedCodeData = sharedCode;
    return sharedCode;
  }

  async getSharedFiles(): Promise<SharedFile[]> {
    return Array.from(this.sharedFiles.values());
  }

  async getSharedFile(id: string): Promise<SharedFile | undefined> {
    return this.sharedFiles.get(id);
  }

  async createSharedFile(data: InsertSharedFile): Promise<SharedFile> {
    const id = randomUUID();
    const now = new Date();
    const sharedFile: SharedFile = {
      id,
      filename: data.filename,
      objectPath: data.objectPath,
      fileSize: data.fileSize,
      uploadedAt: now,
    };
    
    this.sharedFiles.set(id, sharedFile);
    return sharedFile;
  }

  async deleteSharedFile(id: string): Promise<boolean> {
    return this.sharedFiles.delete(id);
  }
}

export class DatabaseStorage implements IStorage {
  private db;

  constructor(databaseUrl: string) {
    const sql = neon(databaseUrl);
    this.db = drizzle(sql);
  }

  async getUser(id: string): Promise<User | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.username, username));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await this.db.insert(users).values(insertUser).returning();
    return user;
  }

  async getSharedCode(): Promise<SharedCode | undefined> {
    const [code] = await this.db
      .select()
      .from(sharedCode)
      .orderBy(desc(sharedCode.updatedAt))
      .limit(1);
    return code;
  }

  async updateSharedCode(data: UpdateSharedCode): Promise<SharedCode | undefined> {
    const existing = await this.getSharedCode();
    if (!existing) {
      return this.createSharedCode({
        content: data.content ?? "",
        language: data.language ?? "text",
      });
    }

    const [updated] = await this.db
      .update(sharedCode)
      .set({
        content: data.content ?? existing.content,
        language: data.language ?? existing.language,
        updatedAt: new Date(),
      })
      .where(eq(sharedCode.id, existing.id))
      .returning();

    return updated;
  }

  async createSharedCode(data: InsertSharedCode): Promise<SharedCode> {
    const [created] = await this.db
      .insert(sharedCode)
      .values({
        content: data.content ?? "",
        language: data.language ?? "text",
      })
      .returning();
    return created;
  }

  async getSharedFiles(): Promise<SharedFile[]> {
    return this.db
      .select()
      .from(sharedFiles)
      .orderBy(desc(sharedFiles.uploadedAt));
  }

  async getSharedFile(id: string): Promise<SharedFile | undefined> {
    const [file] = await this.db
      .select()
      .from(sharedFiles)
      .where(eq(sharedFiles.id, id));
    return file;
  }

  async createSharedFile(data: InsertSharedFile): Promise<SharedFile> {
    const [created] = await this.db
      .insert(sharedFiles)
      .values(data)
      .returning();
    return created;
  }

  async deleteSharedFile(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(sharedFiles)
      .where(eq(sharedFiles.id, id))
      .returning({ id: sharedFiles.id });
    return deleted.length > 0;
  }
}

export const storage: IStorage = process.env.DATABASE_URL
  ? new DatabaseStorage(process.env.DATABASE_URL)
  : new MemStorage();
