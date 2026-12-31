import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { extname } from "node:path";

const MIME_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

const Paper = z.object({
  subject: z.object({
    code: z.string().min(1).nullable(),
    name: z.string().min(1).nullable(),
    semester: z.number().int().min(1).max(8).nullable(),
  }),
  paper: z.object({
    year: z.number().int().min(1970).max(2100).nullable(),
    maxMarks: z.number().int().min(1).max(100).nullable(),
  }),
  branches: z
    .array(z.object({ branch: z.string().min(1) }))
    .min(1)
    .nullable(),
  questions: z
    .array(
      z.object({
        number: z.string().min(1).nullable().describe('Main number plus letter, e.g. "2a"'),
        marks: z.string().min(1).nullable(),
        parts: z.array(z.object({
            label: z.string().min(1).nullable().describe('Roman numerals only, e.g. "iii"'),
            text: z.string().min(1).nullable()
        })).min(1)
      }),
    )
    .min(1),
});

function getMediaType(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  const mediaType = MIME_TYPES[ext];
  if (!mediaType)
    throw new Error(`Invalid File Format: ${ext || "no extension"}`);
  return mediaType;
}

async function main() {
  const paths = process.argv.slice(2);
  const pages = await Promise.all(
    paths.map(async (p) => {
      const data = await readFile(p);
      return { type: "file" as const, data, mediaType: getMediaType(p) };
    }),
  );

  const { output } = await generateText({
    model: google("gemini-3.5-flash-lite"),
    output: Output.object({ schema: Paper }),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Copy the text exactly as it is printed, \
                   and return null if you can't read something.\
                   The main number (Q 2) and the letter (a) may be printed separately.\
                   Always combine them: number = '2a', label = 'ii'.\
                   A label is only a roman numeral, never a letter.",
          },
          ...pages,
        ],
      },
    ],
  });

  const examType = output.paper.maxMarks
    ? output.paper.maxMarks > 50
      ? "end-term"
      : "mid-term"
    : "unknown";
  const result = { ...output, paper: { ...output.paper, examType: examType } };

  //   console.log(output);
  await writeFile(
    "scripts/paper-output.json",
    JSON.stringify(result, null, 2) + "\n",
    "utf8",
  );
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
