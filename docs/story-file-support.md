# Story Radio — local story file support (development branch)

## Scope
The new import review is available under Bookshelf → Import a story.
Supported parsers: UTF-8 TXT, Markdown, HTML, DOCX, EPUB, and text-bearing PDF.
Input limit 16 MiB, extracted text limit 4 MiB, ZIP expansion limit 64 MiB,
and PDF limit 500 pages. Original source files are never edited.
Confirming an import creates new IDs and writes book, shelf, and chapters in
one IndexedDB transaction. The document is never uploaded. HTML is rendered
as inert text, and its scripts, styles, embedded objects and external resources
are not loaded into the reader. EPUB reading order comes from its spine.
DOCX headings use Heading1/Heading2 where detected. PDF pages become chapters.
The review displays the first section, editable title and section count.

PDF extraction requires the pinned local PDF.js modules and supporting data
bundled by scripts/prepare.py. Compressed EPUB and DOCX need WebView support for
DecompressionStream('deflate-raw'). Protected documents, invalid encodings,
oversize archives and damaged entries are rejected. Image-only scanned PDFs
require future OCR. Complex layouts, document images, tables and formatting
are not preserved. Review imported text for order and completeness.

Edit → Export this story prepares TXT from saved chapter records. On platforms
where Blob downloads aren't handled by the native WebView, copy the prepared
text instead. Export does not include cover images or voices; the existing
bookshelf JSON backup remains the preservation format. PDF, EPUB, DOCX,
Markdown and audiobook export are future work.

## Test plan
- Run node --test tests/writing-order.test.cjs tests/story-files.test.cjs.
- Run scripts/prepare.py on a build machine; verify local PDF.js assets and licence.
- On desktop and Android, import real UTF-8, HTML, DOCX, EPUB and readable PDF
  fixtures with expected text; verify order, review, cancel, retry, persistence,
  and no external requests. Test corrupt/protected/scanned files and storage failure.
- Verify that a second import does not overwrite an existing story.
- Reopen the app, listen using existing narrator/cast, and verify preserved
  chapter and listening positions. Back up the bookshelf before beta testing.
- Test download/copy across Android, Windows, macOS and Linux.
- Do not release until device tests and dependency/security review pass.

No Supabase setup or release is required for these local changes.
