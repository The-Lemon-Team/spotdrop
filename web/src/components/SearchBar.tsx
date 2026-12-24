import React, { memo } from 'react';
import { Search, X } from 'lucide-react';

interface SearchBarProps {
  value: string;
  onChange: (val: string) => void;
}

export const SearchBar: React.FC<SearchBarProps> = memo(function SearchBar({ value, onChange }) {
  return (
    <div className="relative w-full">
      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
        <Search className="w-4 h-4 text-[#E8FF47]" />
      </div>

      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Поиск по трекам, артистам, альбомам или #тегам..."
        className="w-full pl-11 pr-10 py-3 bg-[#111115] hover:bg-[#16161D] focus:bg-[#16161D] border border-white/[0.08] focus:border-[#E8FF47]/60 rounded-2xl text-[#F5F5F0] placeholder-zinc-500 text-sm font-medium transition-all outline-none"
      />

      {value && (
        <button
          onClick={() => onChange('')}
          className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-zinc-500 hover:text-[#F5F5F0] transition-colors cursor-pointer"
          title="Очистить поиск"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
});
