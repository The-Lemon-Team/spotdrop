import React, { memo, useMemo } from 'react';

interface TagsBarProps {
  selectedTag: string;
  onSelectTag: (tag: string) => void;
  availableTags?: string[];
}

const BASE_TAGS = ['#all', '#favorites', '#charts', '#summer', '#studio', '#spring', '#library'];

export const TagsBar: React.FC<TagsBarProps> = memo(function TagsBar({
  selectedTag,
  onSelectTag,
  availableTags = [],
}) {
  const allTags = useMemo(() => {
    return Array.from(new Set([...BASE_TAGS, ...availableTags]));
  }, [availableTags]);

  return (
    <div className="flex items-center space-x-2 overflow-x-auto py-1 scrollbar-none no-scrollbar">
      {allTags.map((tag) => {
        const isSelected = selectedTag === tag;
        return (
          <button
            key={tag}
            onClick={() => onSelectTag(tag)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all border cursor-pointer ${
              isSelected
                ? 'bg-[#E8FF47] text-[#09090B] border-[#E8FF47] shadow-md shadow-[#E8FF47]/15 font-bold'
                : 'bg-[#111115] text-zinc-400 hover:text-[#F5F5F0] border-white/[0.08] hover:border-white/[0.2]'
            }`}
          >
            {tag}
          </button>
        );
      })}
    </div>
  );
});
