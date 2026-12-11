import { useState } from "react";
import { Plus, Save, Trash2, Upload, User, X } from "lucide-react";
import { translateRole, TRANSLATIONS, type UiLang } from "../lib/i18n.ts";
import { GEMINI_TTS_VOICES } from "../shared/promptCompiler.ts";
import type { CharacterProfile, ProjectData } from "../shared/types.ts";

interface CharactersViewProps {
  lang: UiLang;
  project: ProjectData;
  busyAction: string | null;
  onSaveProject: (next: ProjectData) => Promise<void>;
  onUploadFile: (file: File) => Promise<{ url: string }>;
}

export function CharactersView({
  lang,
  project,
  busyAction,
  onSaveProject,
  onUploadFile,
}: CharactersViewProps) {
  const t = TRANSLATIONS[lang];
  const c = t.characters;
  const [characters, setCharacters] = useState<CharacterProfile[]>(project.characters);
  const [selectedId, setSelectedId] = useState<string>(project.characters[0]?.id ?? "");
  const [uploading, setUploading] = useState(false);

  if (
    project.characters.length !== characters.length &&
    !characters.some((ch) => project.characters.some((pc) => pc.id === ch.id))
  ) {
    setCharacters(project.characters);
    setSelectedId(project.characters[0]?.id ?? "");
  }

  const active = characters.find((ch) => ch.id === selectedId) ?? characters[0] ?? null;

  function updateActive(patch: Partial<CharacterProfile>) {
    if (!active) return;
    setCharacters((prev) => prev.map((ch) => (ch.id === active.id ? { ...ch, ...patch } : ch)));
  }

  function addCharacter() {
    const newChar: CharacterProfile = {
      id: `char-${Date.now()}`,
      name: lang === "ru" ? `Новый персонаж ${characters.length + 1}` : `New Character ${characters.length + 1}`,
      role: "supporting",
      description: "",
      physicalAppearance: "",
      ageDescription: "",
      clothing: "",
      distinctiveFeatures: [],
      immutableTraits: [],
      referenceImages: [],
      voiceId: "Kore",
      voiceSpeed: 1.0,
    };
    const next = [...characters, newChar];
    setCharacters(next);
    setSelectedId(newChar.id);
  }

  function removeCharacter(id: string) {
    const next = characters.filter((ch) => ch.id !== id);
    setCharacters(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? "");
  }

  async function handleRefUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !active) return;
    setUploading(true);
    try {
      const res = await onUploadFile(file);
      updateActive({ referenceImages: [...active.referenceImages, res.url] });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  const appearedScenes = active
    ? project.scenes.filter((s) => s.presentCharacterIds.includes(active.id))
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#E6F8FF]">{c.title}</h2>
          <p className="text-xs text-slate-400">{c.desc}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
          <button
            type="button"
            onClick={addCharacter}
            className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[38px] px-3.5 py-2 text-xs font-medium rounded-lg border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-[#E6F8FF] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4 text-[#4DB6D6]" />
            <span>{c.addCharacter}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onSaveProject({ ...project, characters })}
            className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[38px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] shadow-[0_0_16px_rgba(77,182,214,0.14)] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>{busyAction === "save-project" ? t.common.saving : c.saveBible}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
        <aside className="lg:col-span-4 flex lg:flex-col gap-2.5 lg:gap-2 overflow-x-auto lg:overflow-x-visible pb-2 lg:pb-0">
          {characters.length === 0 ? (
            <div className="w-full bg-[#080F16] border border-[#0B2A3D] rounded-xl p-6 text-center text-xs text-slate-400">
              {c.emptyList}
            </div>
          ) : (
            characters.map((char) => {
              const sceneCount = project.scenes.filter((s) => s.presentCharacterIds.includes(char.id)).length;
              const isSelected = active?.id === char.id;
              return (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => setSelectedId(char.id)}
                  className={`min-w-[225px] lg:min-w-0 lg:w-full shrink-0 text-left p-3 sm:p-3.5 rounded-xl border transition-colors flex items-center gap-3.5 ${
                    isSelected
                      ? "bg-[#0B2A3D]/55 border-[#4DB6D6]/75"
                      : "bg-[#080F16] border-[#0B2A3D] hover:border-[#104E6F]"
                  }`}
                >
                  <div className="w-12 h-14 rounded-lg overflow-hidden bg-[#05090E] border border-[#0B2A3D] shrink-0 flex items-center justify-center">
                    {char.referenceImages[0] ? (
                      <img
                        src={char.referenceImages[0]}
                        alt={char.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-5 h-5 text-slate-600" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#E6F8FF] truncate">{char.name}</div>
                    <div className="text-xs text-slate-400 truncate tabular-nums">
                      {translateRole(char.role, lang)} · {sceneCount} {t.common.scenes} · {char.referenceImages.length}{" "}
                      {lang === "ru" ? "реф." : "ref"}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </aside>

        <section className="lg:col-span-8">
          {active ? (
            <div className="bg-[#080F16] border border-[#0B2A3D] rounded-xl p-4 sm:p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#0B2A3D]/80">
                <div>
                  <div className="text-xs font-mono text-[#4DB6D6]">ID: {active.id}</div>
                  <h3 className="text-lg font-semibold text-[#E6F8FF] mt-0.5">{active.name}</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    {c.presentIn}{" "}
                    {appearedScenes.length > 0
                      ? appearedScenes
                          .map((s) => (lang === "ru" ? `Сцена ${s.order}` : `Scene ${s.order}`))
                          .join(", ")
                      : c.presentNone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeCharacter(active.id)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-400 hover:bg-[#0B2A3D]/50 transition-colors shrink-0"
                  title={t.common.delete}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">{c.name}</label>
                  <input
                    type="text"
                    value={active.name}
                    onChange={(e) => updateActive({ name: e.target.value })}
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">{c.role}</label>
                  <select
                    value={active.role}
                    onChange={(e) =>
                      updateActive({ role: e.target.value as CharacterProfile["role"] })
                    }
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  >
                    <option value="protagonist">{translateRole("protagonist", lang)}</option>
                    <option value="antagonist">{translateRole("antagonist", lang)}</option>
                    <option value="supporting">{translateRole("supporting", lang)}</option>
                    <option value="minor">{translateRole("minor", lang)}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">{c.age}</label>
                  <input
                    type="text"
                    value={active.ageDescription}
                    onChange={(e) => updateActive({ ageDescription: e.target.value })}
                    placeholder={lang === "ru" ? "напр. 28 лет" : "e.g. 28 years old"}
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">{c.bio}</label>
                <textarea
                  rows={2}
                  value={active.description}
                  onChange={(e) => updateActive({ description: e.target.value })}
                  className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">{c.appearance}</label>
                  <textarea
                    rows={3}
                    value={active.physicalAppearance}
                    onChange={(e) => updateActive({ physicalAppearance: e.target.value })}
                    placeholder={c.appearancePlaceholder}
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">{c.clothing}</label>
                  <textarea
                    rows={3}
                    value={active.clothing}
                    onChange={(e) => updateActive({ clothing: e.target.value })}
                    placeholder={c.clothingPlaceholder}
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">{c.distinctive}</label>
                  <input
                    type="text"
                    value={active.distinctiveFeatures.join(", ")}
                    onChange={(e) =>
                      updateActive({
                        distinctiveFeatures: e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">{c.immutable}</label>
                  <input
                    type="text"
                    value={active.immutableTraits.join(", ")}
                    onChange={(e) =>
                      updateActive({
                        immutableTraits: e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#0B2A3D]/80">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">{c.voiceAssign}</label>
                  <select
                    value={active.voiceId ?? "Charon"}
                    onChange={(e) => updateActive({ voiceId: e.target.value })}
                    className="w-full rounded-lg bg-[#05090E] border border-[#0B2A3D] px-3 py-2 text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  >
                    {GEMINI_TTS_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {c.voiceSpeed} (<span className="tabular-nums">{(active.voiceSpeed ?? 1.0).toFixed(2)}x</span>)
                  </label>
                  <input
                    type="range"
                    min={0.75}
                    max={1.35}
                    step={0.05}
                    value={active.voiceSpeed ?? 1.0}
                    onChange={(e) => updateActive({ voiceSpeed: Number(e.target.value) })}
                    className="w-full accent-[#4DB6D6] mt-2"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-[#0B2A3D]/80">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h4 className="text-xs font-semibold text-[#E6F8FF]">{c.refsTitle}</h4>
                    <p className="text-[11px] text-slate-500">{c.refsDesc}</p>
                  </div>
                  <label className="cursor-pointer px-3 py-1.5 text-xs font-medium rounded-lg border border-[#104E6F]/70 hover:bg-[#0B2A3D]/60 text-[#E6F8FF] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors">
                    <Upload className="w-3.5 h-3.5 text-[#4DB6D6]" />
                    <span>{uploading ? t.common.uploading : c.uploadPortrait}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleRefUpload} />
                  </label>
                </div>

                {active.referenceImages.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-[#0B2A3D] rounded-lg">
                    {c.noRefs}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-3">
                    {active.referenceImages.map((url, idx) => (
                      <div
                        key={`${url}-${idx}`}
                        className="relative w-28 h-36 rounded-lg overflow-hidden border border-[#104E6F] bg-[#05090E] group"
                      >
                        <img
                          src={url}
                          alt={`${active.name} ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateActive({
                              referenceImages: active.referenceImages.filter((_, i) => i !== idx),
                            })
                          }
                          className="absolute top-1.5 right-1.5 p-1 rounded bg-black/75 text-slate-200 hover:text-rose-400"
                          title={t.common.delete}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
