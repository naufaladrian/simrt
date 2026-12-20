import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ActivityList } from "./components/activity-list";
import { activityListHref } from "./components/activity-list-links";
import type { Activity } from "./queries";

const draft: Activity = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Kerja Bakti",
  description: "Membersihkan saluran air.",
  location: "Gang 1",
  startsAt: new Date("2026-12-20T01:00:00Z"),
  endsAt: new Date("2026-12-20T03:30:00Z"),
  publishedAt: null,
  createdBy: "22222222-2222-4222-8222-222222222222",
  createdAt: new Date("2026-12-01T01:00:00Z"),
  updatedAt: new Date("2026-12-01T01:00:00Z"),
  archivedAt: null,
  archiveReason: null,
};

const published: Activity = {
  ...draft,
  id: "33333333-3333-4333-8333-333333333333",
  title: "Posyandu",
  publishedAt: new Date("2026-12-02T01:00:00Z"),
};

const rows = [draft, published];

function render(props: {
  canAdd?: boolean;
  canEdit?: boolean;
  canPublish?: boolean;
}) {
  return renderToStaticMarkup(
    createElement(ActivityList, {
      rows,
      counts: { all: 2, draft: 1, published: 1, archived: 0 },
      status: "all",
      search: "",
      groupName: "Bapak-bapak",
      canAdd: props.canAdd ?? false,
      canEdit: props.canEdit ?? false,
      canPublish: props.canPublish ?? false,
    }),
  );
}

describe("tampilan daftar Kegiatan", () => {
  it("menampilkan nama kelompok, status, pencarian, dan tombol sesuai izin", () => {
    const viewerHtml = render({});
    expect(viewerHtml).toContain("Bapak-bapak");
    expect(viewerHtml).toContain("Draf");
    expect(viewerHtml).toContain("Dipublikasikan");
    expect(viewerHtml).toContain("Cari judul kegiatan");
    expect(viewerHtml).toContain("20 Des 2026 · 08.00–10.30 WIB");
    expect(viewerHtml).not.toContain("Tambah Kegiatan");
    expect(viewerHtml).not.toContain(">Ubah<");
    expect(viewerHtml.match(/>Pratinjau</g)).toHaveLength(2);
    expect(viewerHtml).toContain(`aksi=preview&amp;id=${draft.id}`);

    const editorHtml = render({ canAdd: true, canEdit: true });
    expect(editorHtml).toContain("Tambah Kegiatan");
    expect(editorHtml.match(/>Ubah</g)).toHaveLength(1);

    const publisherHtml = render({
      canAdd: true,
      canEdit: true,
      canPublish: true,
    });
    expect(publisherHtml.match(/>Ubah</g)).toHaveLength(2);
  });

  it("mempertahankan filter status dan pencarian saat membuka dialog", () => {
    expect(
      activityListHref("published", "kerja bakti", {
        mode: "detail",
        id: draft.id,
      }),
    ).toBe(
      `/kegiatan?status=published&cari=kerja+bakti&aksi=detail&id=${draft.id}`,
    );
    expect(activityListHref("all", "")).toBe("/kegiatan");
  });
});
