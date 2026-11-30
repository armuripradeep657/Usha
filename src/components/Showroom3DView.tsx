import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Layers,
  RotateCcw,
  RotateCw,
  Sun,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  CONCRETE_FINISHES,
  SHOWROOM_MODELS,
  type ConcreteFinishId,
  type ShowroomModelId,
} from '../three/precastModels';
import {
  ShowroomEngine,
  type CameraPresetId,
  type LightingMoodId,
} from '../three/ShowroomEngine';
import { tr } from '../utils/i18n';

interface Showroom3DViewProps {
  initialModel?: ShowroomModelId;
  onBack: () => void;
}

const CAMERA_PRESETS: Array<{ id: CameraPresetId; label: string; labelTe: string }> = [
  { id: 'hero', label: '3/4', labelTe: '3/4' },
  { id: 'front', label: 'Front', labelTe: 'ముందు' },
  { id: 'top', label: 'Top', labelTe: 'పైనుండి' },
  { id: 'detail', label: 'Detail', labelTe: 'దగ్గరగా' },
];

const LIGHTING_MOODS: Array<{ id: LightingMoodId; label: string; labelTe: string }> = [
  { id: 'morning', label: 'Morning', labelTe: 'ఉదయం' },
  { id: 'studio', label: 'Studio', labelTe: 'స్టూడియో' },
  { id: 'sunset', label: 'Golden', labelTe: 'సాయంత్రం' },
];

export function Showroom3DView({
  initialModel = 'tulasikota',
  onBack,
}: Showroom3DViewProps) {
  const { catalogLanguage } = useApp();
  const lang = catalogLanguage;
  const isTe = lang === 'te';

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ShowroomEngine | null>(null);

  const [selectedModel, setSelectedModel] = useState<ShowroomModelId>(initialModel);
  const [selectedFinish, setSelectedFinish] = useState<ConcreteFinishId>('opc_grey');
  const [lightingMood, setLightingMood] = useState<LightingMoodId>('studio');
  const [activeCamera, setActiveCamera] = useState<CameraPresetId>('hero');
  const [explode, setExplode] = useState(0);
  const [autoRotate, setAutoRotate] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [hoveredPart, setHoveredPart] = useState<string | null>(null);

  const activeMeta =
    SHOWROOM_MODELS.find((m) => m.id === selectedModel) || SHOWROOM_MODELS[0];

  // Mount Three.js engine once onto the isolated canvas container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new ShowroomEngine(mountEl, initialModel, {
      onHoverPart: (label) => setHoveredPart(label),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcut: H toggles dock, Escape returns to app
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockExpanded((prev) => !prev);
      } else if (e.key === 'Escape') {
        onBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  const handleSelectModel = (id: ShowroomModelId) => {
    setSelectedModel(id);
    setActiveCamera('hero');
    engineRef.current?.setModel(id, false);
  };

  const handleSelectFinish = (id: ConcreteFinishId) => {
    setSelectedFinish(id);
    engineRef.current?.setFinish(id);
  };

  const handleSelectLighting = (mood: LightingMoodId) => {
    setLightingMood(mood);
    engineRef.current?.setLightingMood(mood);
  };

  const handleSelectCamera = (preset: CameraPresetId) => {
    setActiveCamera(preset);
    engineRef.current?.setCameraPreset(preset);
  };

  const handleExplodeChange = (val: number) => {
    setExplode(val);
    engineRef.current?.setExplode(val);
  };

  const handleToggleAutoRotate = () => {
    setAutoRotate((prev) => {
      const next = !prev;
      engineRef.current?.setAutoRotate(next);
      return next;
    });
  };

  const handleResetView = () => {
    setExplode(0);
    setAutoRotate(false);
    setActiveCamera('hero');
    engineRef.current?.setExplode(0);
    engineRef.current?.setAutoRotate(false);
    engineRef.current?.setCameraPreset('hero');
  };

  return (
    <div className="fixed inset-0 z-40 w-screen h-screen overflow-hidden select-none bg-[#1e2530]">
      {/* Isolated WebGL Canvas Mount — zero sibling state children */}
      <div
        ref={canvasMountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label={tr(lang, 'Interactive 3D Precast Cement Showroom', 'ఇంటరాక్టివ్ 3D ప్రీకాస్ట్ సిమెంట్ షోరూమ్')}
      />

      {/* Minimal Top-Left Header & Spec Badge (solid/rgba surface, zero backdrop-filter) */}
      <div className="fixed top-4 left-4 z-10 max-w-[min(360px,calc(100vw-32px))] pointer-events-auto">
        <div className="rounded-2xl bg-[#101824]/92 border border-white/12 px-3.5 py-2.5 shadow-xl text-white space-y-1.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors cursor-pointer shrink-0"
              title={tr(lang, 'Back to App (Esc)', 'యాప్‌కు తిరిగి వెళ్ళండి')}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Back', 'వెనుకకు')}</span>
            </button>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold font-display leading-tight truncate text-white">
                {isTe ? activeMeta.nameTe : activeMeta.name}
              </p>
              <p className="text-[11px] text-amber-300/90 font-medium truncate">
                {activeMeta.grade} · {activeMeta.dimensions}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px] text-slate-300">
            <span>
              {tr(lang, 'Weight:', 'బరువు:')} <strong className="text-white">{activeMeta.weight}</strong>
            </span>
            <span className="text-emerald-300 font-semibold">{activeMeta.priceHint}</span>
          </div>

          {hoveredPart && (
            <div className="pt-1 border-t border-white/10 text-[11px] text-cyan-300 font-medium truncate">
              {tr(lang, 'Part:', 'భాగం:')} {hoveredPart}
            </div>
          )}
        </div>
      </div>

      {/* Single Compact Collapsible Bottom-Center Dock (solid/rgba surface, zero backdrop-filter) */}
      <div className="fixed bottom-3.5 left-1/2 -translate-x-1/2 z-10 w-[min(900px,calc(100vw-20px))] pointer-events-auto">
        <div className="rounded-2xl bg-[#101824]/92 border border-white/12 shadow-2xl text-white overflow-hidden">
          {/* Top Strip: Product Selector + Collapse Toggle */}
          <div className="flex items-center gap-1.5 px-2.5 py-2">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0">
              {SHOWROOM_MODELS.map((model) => {
                const active = model.id === selectedModel;
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => handleSelectModel(model.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                      active
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/8 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    {isTe ? model.nameTe : model.name}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setDockExpanded((v) => !v)}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer shrink-0"
              title={
                dockExpanded
                  ? tr(lang, 'Collapse controls (H)', 'కంట్రోల్స్ మూయండి (H)')
                  : tr(lang, 'Expand controls (H)', 'కంట్రోల్స్ తెరవండి (H)')
              }
            >
              {dockExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Expandable Compact Controls Row */}
          {dockExpanded && (
            <div className="px-3 py-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[11px]">
              {/* Concrete Finish Swatches */}
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400 font-medium">
                  {tr(lang, 'Finish', 'రంగు')}
                </span>
                <div className="flex items-center gap-1.5">
                  {CONCRETE_FINISHES.map((finish) => {
                    const active = finish.id === selectedFinish;
                    return (
                      <button
                        key={finish.id}
                        type="button"
                        onClick={() => handleSelectFinish(finish.id)}
                        title={isTe ? finish.labelTe : finish.label}
                        className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                          active
                            ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-[#101824] scale-110'
                            : 'ring-1 ring-white/30 hover:scale-105'
                        }`}
                        style={{ backgroundColor: finish.swatchHex }}
                        aria-label={isTe ? finish.labelTe : finish.label}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Exploded / Rebar Inspection Slider */}
              <div className="flex items-center gap-2 min-w-[165px]">
                <Layers className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="text-slate-300 font-medium whitespace-nowrap">
                  {tr(lang, 'Rebar / Explode', 'రీబార్ / విడదీయు')}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={explode}
                  onChange={(e) => handleExplodeChange(Number(e.target.value))}
                  className="w-20 sm:w-24 accent-amber-400 cursor-pointer"
                  aria-label={tr(lang, 'Exploded view cutaway', 'విడిభాగాల పరిశీలన')}
                />
              </div>

              {/* Camera Presets */}
              <div className="flex items-center gap-1">
                {CAMERA_PRESETS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => handleSelectCamera(cam.id)}
                    className={`px-2 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                      activeCamera === cam.id
                        ? 'bg-cyan-400 text-slate-950'
                        : 'bg-white/8 text-slate-300 hover:bg-white/16'
                    }`}
                  >
                    {isTe ? cam.labelTe : cam.label}
                  </button>
                ))}
              </div>

              {/* Lighting Mood + Spin + Reset */}
              <div className="flex items-center gap-1">
                <Sun className="w-3.5 h-3.5 text-amber-300 mr-0.5 shrink-0" />
                {LIGHTING_MOODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectLighting(m.id)}
                    className={`px-2 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                      lightingMood === m.id
                        ? 'bg-white text-slate-950'
                        : 'bg-white/8 text-slate-300 hover:bg-white/16'
                    }`}
                  >
                    {isTe ? m.labelTe : m.label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={handleToggleAutoRotate}
                  className={`ml-1 p-1.5 rounded-lg cursor-pointer transition-colors ${
                    autoRotate
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-white/8 text-slate-300 hover:bg-white/16'
                  }`}
                  title={tr(lang, 'Toggle turntable spin', 'తిరిగే మోడ్')}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleResetView}
                  className="p-1.5 rounded-lg bg-white/8 text-slate-300 hover:bg-white/16 cursor-pointer transition-colors"
                  title={tr(lang, 'Reset view', 'రీసెట్')}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
