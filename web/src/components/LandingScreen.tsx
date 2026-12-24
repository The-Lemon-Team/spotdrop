import React, { useState, useRef, type DragEvent, type ChangeEvent } from 'react';
import {
  UploadCloud,
  FileJson,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  ListMusic,
  Heart,
  User,
  Link2,
  Disc3,
  Headphones,
} from 'lucide-react';
import { createAndUploadProfile } from '../importer/spotifyImporter';
import { VinylDisc } from './VinylDisc';
import { YouTubeIcon } from './YouTubeIcon';

interface LandingScreenProps {
  onOpenProfile: (profileId: string) => void;
}

const PRESET_EMOJIS = ['💿', '🎧', '🍋', '🎵', '🔥', '🌌', '🎸', '⚡', '🌴', '💎'];

export const LandingScreen: React.FC<LandingScreenProps> = ({ onOpenProfile }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [libraryFile, setLibraryFile] = useState<File | null>(null);
  const [playlistFiles, setPlaylistFiles] = useState<File[]>([]);
  const [profileName, setProfileName] = useState('');
  const [selectedEmoji, setSelectedEmoji] = useState('💿');
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const addPlaylistInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const processFileList = (files: FileList | File[]) => {
    setErrorMessage(null);
    let newLibFile = libraryFile;
    const newPlaylists: File[] = [...playlistFiles];
    let detectedAny = false;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const name = file.name.toLowerCase();

      if (name.includes('yourlibrary') || name.includes('library')) {
        newLibFile = file;
        detectedAny = true;
      } else if (name.includes('playlist')) {
        if (!newPlaylists.some((f) => f.name === file.name && f.size === file.size)) {
          newPlaylists.push(file);
        }
        detectedAny = true;
      } else if (name.endsWith('.json')) {
        if (!newLibFile) {
          newLibFile = file;
        } else if (!newPlaylists.some((f) => f.name === file.name && f.size === file.size)) {
          newPlaylists.push(file);
        }
        detectedAny = true;
      }
    }

    if (!detectedAny && files.length > 0) {
      setErrorMessage(
        'Выберите файлы YourLibrary.json или Playlist1.json, Playlist2.json... из архива Spotify.'
      );
      return;
    }

    setLibraryFile(newLibFile);
    setPlaylistFiles(newPlaylists);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFileList(e.dataTransfer.files);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFileList(e.target.files);
    }
  };

  const handleAddMorePlaylists = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const added: File[] = [];
      for (let i = 0; i < e.target.files.length; i++) {
        const f = e.target.files[i];
        if (!playlistFiles.some((item) => item.name === f.name && item.size === f.size)) {
          added.push(f);
        }
      }
      setPlaylistFiles((prev) => [...prev, ...added]);
    }
  };

  const removePlaylistFile = (index: number) => {
    setPlaylistFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const removeLibraryFile = () => {
    setLibraryFile(null);
  };

  const handleStartImport = async () => {
    if (!libraryFile && playlistFiles.length === 0) {
      setErrorMessage('Выберите хотя бы один файл: YourLibrary.json или Playlist.json');
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    setProcessingStatus('Чтение файлов...');

    try {
      let libText: string | null = null;
      if (libraryFile) {
        setProcessingStatus(`Чтение библиотеки (${libraryFile.name})...`);
        libText = await libraryFile.text();
      }

      const playlistPayloads: Array<{ name: string; content: string }> = [];
      for (let i = 0; i < playlistFiles.length; i++) {
        const pf = playlistFiles[i];
        setProcessingStatus(`Чтение плейлиста ${i + 1} из ${playlistFiles.length}...`);
        const text = await pf.text();
        playlistPayloads.push({ name: pf.name, content: text });
      }

      setProcessingStatus('Сохранение треклиста и генерация постоянной ссылки...');
      const fallbackName =
        profileName.trim() ||
        libraryFile?.name.replace(/\.[^/.]+$/, '') ||
        'Мой треклист Spotify';

      const result = await createAndUploadProfile(
        fallbackName,
        selectedEmoji,
        libText,
        playlistPayloads.length > 0 ? playlistPayloads : null
      );

      setProcessingStatus('Готово! Открываем треклист...');
      onOpenProfile(result.profileId);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Ошибка при обработке JSON-файлов'
      );
      setIsProcessing(false);
      setProcessingStatus(null);
    }
  };

  const totalFilesCount = (libraryFile ? 1 : 0) + playlistFiles.length;

  return (
    <div className="min-h-screen bg-[#09090B] studio-grain text-[#F5F5F0] flex flex-col justify-between selection:bg-[#E8FF47]/20 selection:text-[#E8FF47]">
      {/* Top Bar */}
      <header className="px-3 sm:px-8 py-3 sm:py-4 flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#09090B]/90 backdrop-blur-xl sticky top-0 z-20 max-w-full overflow-x-clip">
        <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0 flex-1 overflow-hidden">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full vinyl-disc flex items-center justify-center shrink-0">
            <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-[#E8FF47] flex items-center justify-center">
              <Disc3 className="w-2 h-2 sm:w-2.5 sm:h-2.5 text-[#09090B]" />
            </div>
          </div>
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex items-center space-x-2 min-w-0">
              <h1 className="font-display text-sm sm:text-xl font-extrabold tracking-normal sm:tracking-wide text-[#F5F5F0] truncate">
                SPOTDROP
              </h1>
              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-[#E8FF47]/12 text-[#E8FF47] border border-[#E8FF47]/30 whitespace-nowrap shrink-0">
                LEMON MUSIC
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 truncate">
              Личная музыкальная библиотека &amp; JSON-импорт
            </p>
          </div>
        </div>

        <button
          onClick={() => onOpenProfile('beta')}
          className="group flex items-center space-x-1.5 sm:space-x-2 px-3 sm:px-4 py-2 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] text-[#09090B] font-extrabold text-xs transition-all cursor-pointer shadow-lg shadow-[#E8FF47]/20 shrink-0 whitespace-nowrap"
        >
          <Headphones className="w-3.5 h-3.5 shrink-0" />
          <span className="sm:hidden">Библиотека</span>
          <span className="hidden sm:inline">Личная библиотека</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </header>

      {/* Main Public Drop & Share Area */}
      <main className="max-w-5xl mx-auto px-4 py-8 sm:py-12 w-full flex-1 space-y-10">
        {/* Hero Split */}
        <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#111115] p-6 sm:p-10 shadow-2xl">
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#E8FF47]/15 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="w-full min-w-0 flex-1 text-center md:text-left space-y-4">
              <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.1] text-zinc-300 text-xs font-semibold">
                <Link2 className="w-3.5 h-3.5 text-[#E8FF47]" />
                <span>Публичный режим · YouTube-треклист + постоянная ссылка</span>
              </div>
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.08] text-[#F5F5F0]">
                Импортируй JSON — получи живой треклист по ссылке
              </h2>
              <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-xl">
                Загрузи <code className="text-zinc-200">YourLibrary.json</code> или{' '}
                <code className="text-zinc-200">Playlist*.json</code> из Spotify. Мы сохраним
                треклист и выдадим постоянную ссылку <code className="text-[#E8FF47]">/p/id</code>{' '}
                для воспроизведения через YouTube — легко, мгновенно и без лишнего кэширования.
              </p>
            </div>

            <div className="shrink-0">
              <VinylDisc
                title="SpotDrop"
                artist="Lemon Music"
                isPlaying
                size="lg"
                showTonearm
              />
            </div>
          </div>
        </div>

        {/* Dropzone & Upload Card */}
        <div className="bg-[#111115] border border-white/[0.08] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".json"
            className="hidden"
            onChange={handleFileInputChange}
          />
          <input
            ref={addPlaylistInputRef}
            type="file"
            multiple
            accept=".json"
            className="hidden"
            onChange={handleAddMorePlaylists}
          />

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-8 sm:p-10 text-center transition-all cursor-pointer ${
              isDragging
                ? 'border-[#E8FF47] bg-[#E8FF47]/10 scale-[1.01]'
                : totalFilesCount > 0
                ? 'border-emerald-500/40 bg-emerald-500/[0.04]'
                : 'border-white/[0.12] hover:border-[#E8FF47]/50 hover:bg-white/[0.02]'
            }`}
          >
            <div className="w-14 h-14 mx-auto rounded-2xl bg-white/[0.05] border border-white/[0.1] flex items-center justify-center mb-4 text-[#E8FF47]">
              {totalFilesCount > 0 ? (
                <CheckCircle2 className="w-7 h-7 text-emerald-400" />
              ) : (
                <UploadCloud className="w-7 h-7" />
              )}
            </div>
            <h3 className="font-display text-lg font-bold text-[#F5F5F0] mb-1">
              {totalFilesCount > 0
                ? `Выбрано файлов: ${totalFilesCount}`
                : 'Перетащите JSON-файлы Spotify сюда'}
            </h3>
            <p className="text-xs sm:text-sm text-zinc-400">
              Поддерживаются <span className="text-zinc-200">YourLibrary.json</span> и любое количество{' '}
              <span className="text-zinc-200">Playlist1.json, Playlist2.json…</span>
            </p>
          </div>

          {/* Selected Files List */}
          {totalFilesCount > 0 && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {libraryFile && (
                  <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <Heart className="w-4 h-4 text-rose-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#F5F5F0] truncate">
                          {libraryFile.name}
                        </p>
                        <p className="text-[10px] text-zinc-500">Библиотека треков</p>
                      </div>
                    </div>
                    <button
                      onClick={removeLibraryFile}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {playlistFiles.map((pf, idx) => (
                  <div
                    key={`${pf.name}-${idx}`}
                    className="flex items-center justify-between p-3 rounded-xl bg-white/[0.04] border border-white/[0.08]"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <ListMusic className="w-4 h-4 text-[#E8FF47] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#F5F5F0] truncate">{pf.name}</p>
                        <p className="text-[10px] text-zinc-500">Файл плейлистов</p>
                      </div>
                    </div>
                    <button
                      onClick={() => removePlaylistFile(idx)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                onClick={() => addPlaylistInputRef.current?.click()}
                className="inline-flex items-center space-x-1.5 text-xs font-semibold text-[#E8FF47] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить ещё файл Playlist.json</span>
              </button>

              {/* Profile Name & Emoji */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/[0.07]">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-400 flex items-center space-x-1.5">
                    <User className="w-3.5 h-3.5 text-[#E8FF47]" />
                    <span>Название треклиста</span>
                  </label>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    placeholder="Например: Мой Винил 2026"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/[0.1] focus:border-[#E8FF47] text-sm text-[#F5F5F0] placeholder-zinc-600 outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-400">Обложка-символ</label>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setSelectedEmoji(em)}
                        className={`w-9 h-9 rounded-xl flex items-center justify-center text-base border transition-all cursor-pointer ${
                          selectedEmoji === em
                            ? 'bg-[#E8FF47]/20 border-[#E8FF47] scale-105'
                            : 'bg-[#09090B] border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="flex items-center space-x-2 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Action Row */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1.5 text-xs text-zinc-500">
              <span className="inline-flex items-center space-x-1.5 whitespace-nowrap">
                <YouTubeIcon className="w-4 h-4 text-rose-400 shrink-0" />
                <span>YouTube-треклист</span>
              </span>
              <span className="inline-flex items-center space-x-1.5 whitespace-nowrap">
                <Link2 className="w-4 h-4 text-[#E8FF47] shrink-0" />
                <span>Постоянная ссылка /p/:id</span>
              </span>
              <span className="inline-flex items-center space-x-1.5 whitespace-nowrap">
                <FileJson className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Без тяжёлого кэша</span>
              </span>
            </div>

            <button
              onClick={handleStartImport}
              disabled={isProcessing || totalFilesCount === 0}
              className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 px-6 py-3 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] disabled:opacity-40 text-[#09090B] font-extrabold text-sm shadow-lg shadow-[#E8FF47]/20 transition-all cursor-pointer"
            >
              <span>{isProcessing ? processingStatus || 'Создание...' : 'Создать постоянный треклист'}</span>
              {!isProcessing && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </main>

      <footer className="px-6 py-5 border-t border-white/[0.06] text-center text-xs text-zinc-500">
        SpotDrop · Lemon Music · Личная фонотека и лёгкие публичные треклисты
      </footer>
    </div>
  );
};
