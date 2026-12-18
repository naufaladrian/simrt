import type {
  AnnouncementOrganization,
  AnnouncementPosterProps,
} from "./components/announcement-poster";
import { formatActivitySchedule } from "./time";

export type AnnouncementImageData = Pick<
  AnnouncementPosterProps,
  | "organization"
  | "groupLabel"
  | "title"
  | "description"
  | "location"
  | "startsAt"
  | "endsAt"
>;

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 72;
const CONTENT_WIDTH = WIDTH - MARGIN * 2;

const colors = {
  white: "#ffffff",
  brand50: "#f0faf3",
  brand100: "#dcf2e3",
  brand200: "#bae5c8",
  brand700: "#1f683c",
  brand900: "#16432b",
  neutral500: "#6b756f",
  neutral600: "#4f5853",
  neutral700: "#384039",
  neutral900: "#151917",
};

function font(weight: number, size: number, family: string): string {
  return `${weight} ${size}px ${family}`;
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = words
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

  return initials || "RT";
}

function getOrganizationLocation(
  organization: AnnouncementOrganization,
): string {
  return [
    organization.kelurahanDesa,
    organization.kecamatan,
    organization.kotaKabupaten,
  ]
    .filter(Boolean)
    .join(", ");
}

function fitEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  let result = `${text.trimEnd()}…`;

  while (result.length > 1 && ctx.measureText(result).width > maxWidth) {
    result = `${result.slice(0, -2).trimEnd()}…`;
  }

  return result;
}

function fitSingleLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  return fitEllipsis(ctx, text, maxWidth);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): { lines: string[]; truncated: boolean } {
  const paragraphs = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const lines: string[] = [];
  let truncated = false;
  let stopped = false;

  function addLine(line: string): boolean {
    if (lines.length >= maxLines) {
      truncated = true;
      return false;
    }
    lines.push(line);
    return true;
  }

  for (const paragraph of paragraphs) {
    if (stopped) {
      truncated = true;
      break;
    }

    const words = paragraph.trim().split(/\s+/).filter(Boolean);

    if (words.length === 0) {
      if (!addLine("")) stopped = true;
      continue;
    }

    let current = "";

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;

      if (!current || ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (!addLine(current)) {
          stopped = true;
          current = "";
          break;
        }
        current = word;
      }
    }

    if (stopped) break;

    if (current && !addLine(current)) {
      stopped = true;
    }
  }

  if (truncated && lines.length > 0) {
    lines[lines.length - 1] = fitEllipsis(
      ctx,
      lines[lines.length - 1],
      maxWidth,
    );
  } else if (truncated) {
    lines.push("…");
  }

  return { lines, truncated };
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function drawAnnouncement(
  ctx: CanvasRenderingContext2D,
  data: AnnouncementImageData,
  family: string,
) {
  const { organization, groupLabel, title, description, location } = data;

  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = colors.white;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.strokeStyle = colors.brand200;
  ctx.lineWidth = 4;
  roundedRect(ctx, 20, 20, WIDTH - 40, HEIGHT - 40, 36);
  ctx.stroke();

  const avatarX = MARGIN + 44;
  const avatarY = MARGIN + 44;

  ctx.fillStyle = colors.brand700;
  ctx.beginPath();
  ctx.arc(avatarX, avatarY, 44, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = colors.white;
  ctx.font = font(700, 30, family);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(getInitials(organization.name), avatarX, avatarY + 2);

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  ctx.font = font(600, 24, family);
  const groupPadding = 24;
  const groupWidth = Math.max(
    100,
    ctx.measureText(groupLabel).width + groupPadding * 2,
  );
  const groupX = WIDTH - MARGIN - groupWidth;
  const groupY = MARGIN + 12;

  ctx.fillStyle = colors.brand100;
  roundedRect(ctx, groupX, groupY, groupWidth, 50, 25);
  ctx.fill();

  ctx.fillStyle = colors.brand900;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(groupLabel, groupX + groupWidth / 2, groupY + 26);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  const nameX = MARGIN + 112;
  const nameMaxWidth = Math.max(120, groupX - 20 - nameX);

  ctx.fillStyle = colors.neutral900;
  ctx.font = font(700, 34, family);
  ctx.fillText(
    fitSingleLine(ctx, organization.name, nameMaxWidth),
    nameX,
    MARGIN + 38,
  );

  ctx.fillStyle = colors.neutral600;
  ctx.font = font(500, 24, family);
  ctx.fillText(
    `RT ${organization.rt} / RW ${organization.rw}`,
    nameX,
    MARGIN + 78,
  );

  const badgeY = MARGIN + 150;
  ctx.font = font(700, 24, family);
  const badgeWidth = ctx.measureText("PENGUMUMAN").width + 56;

  ctx.fillStyle = colors.brand700;
  roundedRect(ctx, MARGIN, badgeY, badgeWidth, 52, 26);
  ctx.fill();

  ctx.fillStyle = colors.white;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("PENGUMUMAN", MARGIN + badgeWidth / 2, badgeY + 27);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  const titleTop = badgeY + 52 + 38;
  ctx.fillStyle = colors.neutral900;
  ctx.font = font(700, 62, family);
  const titleLines = wrapLines(ctx, title, CONTENT_WIDTH, 4);
  titleLines.lines.forEach((line, index) => {
    ctx.fillText(line, MARGIN, titleTop + index * 76);
  });

  const panelY = titleTop + titleLines.lines.length * 76 + 36;
  const panelPadding = 28;
  const scheduleFont = font(700, 32, family);
  const locationFont = font(400, 28, family);

  ctx.font = scheduleFont;
  const scheduleLines = wrapLines(
    ctx,
    formatActivitySchedule(data.startsAt, data.endsAt),
    CONTENT_WIDTH - panelPadding * 2,
    2,
  );
  ctx.font = locationFont;
  const locationLines = wrapLines(
    ctx,
    `Lokasi: ${location}`,
    CONTENT_WIDTH - panelPadding * 2,
    2,
  );

  const scheduleLineHeight = 44;
  const locationLineHeight = 38;
  const panelHeight =
    panelPadding * 2 +
    scheduleLines.lines.length * scheduleLineHeight +
    10 +
    locationLines.lines.length * locationLineHeight;

  ctx.fillStyle = colors.brand50;
  roundedRect(ctx, MARGIN, panelY, CONTENT_WIDTH, panelHeight, 20);
  ctx.fill();

  let lineTop = panelY + panelPadding;
  ctx.fillStyle = colors.neutral900;
  ctx.font = scheduleFont;
  scheduleLines.lines.forEach((line) => {
    ctx.fillText(line, MARGIN + panelPadding, lineTop);
    lineTop += scheduleLineHeight;
  });

  lineTop += 10;
  ctx.fillStyle = colors.neutral600;
  ctx.font = locationFont;
  locationLines.lines.forEach((line) => {
    ctx.fillText(line, MARGIN + panelPadding, lineTop);
    lineTop += locationLineHeight;
  });

  const organizationLocation = getOrganizationLocation(organization);
  const footerTextTop = HEIGHT - MARGIN - 30;
  const descriptionTop = panelY + panelHeight + 38;
  const descriptionBottom = organizationLocation
    ? footerTextTop - 34
    : HEIGHT - MARGIN;
  const descriptionLineHeight = 46;
  const maxDescriptionLines = Math.max(
    1,
    Math.floor((descriptionBottom - descriptionTop) / descriptionLineHeight),
  );

  ctx.fillStyle = colors.neutral700;
  ctx.font = font(400, 30, family);
  const descriptionLines = wrapLines(
    ctx,
    description,
    CONTENT_WIDTH,
    maxDescriptionLines,
  );
  descriptionLines.lines.forEach((line, index) => {
    ctx.fillText(line, MARGIN, descriptionTop + index * descriptionLineHeight);
  });

  if (organizationLocation) {
    ctx.strokeStyle = colors.brand100;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN, footerTextTop - 26);
    ctx.lineTo(WIDTH - MARGIN, footerTextTop - 26);
    ctx.stroke();

    ctx.fillStyle = colors.neutral500;
    ctx.font = font(400, 22, family);
    ctx.fillText(organizationLocation, MARGIN, footerTextTop);
  }
}

export function announcementPngFileName(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

  return `pengumuman-${slug || "kegiatan"}.png`;
}

export async function downloadAnnouncementPng(
  data: AnnouncementImageData,
): Promise<string> {
  const family =
    getComputedStyle(document.body).fontFamily || "sans-serif";

  try {
    await document.fonts.ready;
  } catch {
    // Font khusus hanya dekoratif; gambar tetap dibuat dengan font cadangan.
  }

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Kanvas pengumuman tidak tersedia.");
  }

  drawAnnouncement(ctx, data, family);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => {
      if (value) {
        resolve(value);
      } else {
        reject(new Error("Gambar pengumuman gagal dibuat."));
      }
    }, "image/png");
  });

  const filename = announcementPngFileName(data.title);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
