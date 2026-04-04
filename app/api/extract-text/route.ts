import { NextResponse } from "next/server";
import mammoth from "mammoth";
import pdfParse from "pdf-parse";
import WordExtractor from "word-extractor";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

export const runtime = "nodejs";

function getExtension(filename: string): string {
  const ext = filename.toLowerCase().split(".").pop();
  return ext ? `.${ext}` : "";
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const uploaded = formData.get("file");

    if (!(uploaded instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    if (uploaded.size > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File is too large. Max size is 15MB." },
        { status: 400 },
      );
    }

    const filename = uploaded.name || "document";
    const ext = getExtension(filename);
    const buffer = Buffer.from(await uploaded.arrayBuffer());

    let text = "";

    if ([".txt", ".md", ".csv", ".json", ".log"].includes(ext)) {
      text = buffer.toString("utf8");
    } else if (ext === ".pdf") {
      const result = await pdfParse(buffer);
      text = result.text ?? "";
    } else if (ext === ".docx") {
      const result = await mammoth.extractRawText({ buffer });
      text = result.value ?? "";
    } else if (ext === ".doc") {
      const tempFilePath = path.join(
        os.tmpdir(),
        `rex-doc-${Date.now()}-${Math.random().toString(36).slice(2)}.doc`,
      );

      try {
        await fs.writeFile(tempFilePath, buffer);
        const extractor = new WordExtractor();
        const extracted = await extractor.extract(tempFilePath);
        text = extracted.getBody();
      } finally {
        await fs.rm(tempFilePath, { force: true });
      }
    } else {
      return NextResponse.json(
        {
          error:
            "Unsupported file format. Use .pdf, .doc, .docx, .txt, .md, .csv, .json, or .log",
        },
        { status: 400 },
      );
    }

    const cleaned = text.replace(/\u0000/g, "").trim();
    if (!cleaned) {
      return NextResponse.json(
        { error: "No readable text found in this document." },
        { status: 400 },
      );
    }

    return NextResponse.json({ text: cleaned });
  } catch {
    return NextResponse.json(
      { error: "Could not process document. Try another file." },
      { status: 500 },
    );
  }
}
