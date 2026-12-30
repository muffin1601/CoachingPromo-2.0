// The design PDF is made in the customer's browser, so it is checked here as
// untrusted input before it is stored or emailed to the sales team. Returns a
// reason to refuse it, or null. Accepts what the designer (jsPDF) produces:
// plain objects and pictures, with nothing that can run, open or carry a file.
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 2;
const FORBIDDEN = /\/(JavaScript|JS|Launch|EmbeddedFiles?|FileAttachment|RichMedia|AA|URI|SubmitForm|ImportData|GoToR|GoToE|XFA|AcroForm|ObjStm|Encrypt)(?![A-Za-z0-9])/;
const STREAM_OBJECT = /^\s*\d+ \d+ obj\s*<<[^()%]*>>\s*$/;

function designPdfProblem(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 100) return "The design file is empty";
  if (buffer.length > MAX_PDF_BYTES) return "The design file is too large";
  const incomplete = "The design file is not a complete PDF";
  const text = buffer.toString("latin1"); // one character per byte
  const header = /^%PDF-1\.\d\r?\n(?:%[^\r\n]*\r?\n)?/.exec(text);
  if (!header || !text.slice(-1024).includes("%%EOF")) return incomplete;

  // Look at the document structure only: picture data can contain any bytes.
  // A stream must directly follow a plain dictionary, so nothing can be hidden
  // from this check by writing "stream" inside a string or a comment.
  let structure = "";
  let position = header[0].length;
  for (;;) {
    const start = text.indexOf("stream", position);
    const part = text.slice(position, start === -1 ? undefined : start);
    structure += part;
    if (start === -1) break;
    if (!STREAM_OBJECT.test(part.slice(part.lastIndexOf("endobj") + (part.includes("endobj") ? 6 : 0)))) return incomplete;
    const end = text.indexOf("endstream", start + 6);
    if (end === -1) return incomplete;
    if (/\/DCTDecode/.test(part.slice(part.lastIndexOf("endobj") + 1)) && !/^\r?\n\xFF\xD8\xFF/.test(text.slice(start + 6, start + 11))) return "A picture in the design file is damaged";
    position = end + 9;
  }
  for (const object of structure.split("endobj")) {
    const plain = object.replace(/\\[\s\S]/g, "");
    if ((plain.match(/\(/g) || []).length !== (plain.match(/\)/g) || []).length) return incomplete;
  }
  structure = structure.replace(/#([0-9a-fA-F]{2})/g, (match, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
  if (FORBIDDEN.test(structure)) return "The design file contains content we do not accept";
  if (!/\/Subtype\s*\/Image(?![A-Za-z])/.test(structure)) return "The design file has no pictures";
  const pages = (structure.match(/\/Type\s*\/Page(?![A-Za-z])/g) || []).length;
  if (pages < 1 || pages > MAX_PAGES) return "The design file has an unexpected number of pages";
  return null;
}

module.exports = { designPdfProblem, MAX_PDF_BYTES };
