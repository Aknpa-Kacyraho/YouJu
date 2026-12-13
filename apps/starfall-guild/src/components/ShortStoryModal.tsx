import type { CharacterDef, CharacterStory } from "../game/content";
import { StoryParagraph, StoryReader } from "./StoryReader";

export function ShortStoryModal({
  character,
  story,
  onClose,
}: {
  character: CharacterDef;
  story: CharacterStory;
  onClose: () => void;
}) {
  return (
    <StoryReader
      storyKey={`short:${character.id}`}
      eyebrow={`角色事件 · 好感 ${story.threshold}`}
      title={story.title}
      meta={`${character.name} · ${character.title}`}
      heroImage={character.art.stage}
      heroAlt={character.name}
      backLabel="关闭"
      onBack={onClose}
      footer={
        <div className="mt-14 border-t border-gold/10 pt-8 text-center">
          <p className="text-[11px] text-parchment/35">记录已归入角色档案。</p>
          <button
            type="button"
            onClick={onClose}
            className="mt-4 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
          >
            收下记录
          </button>
        </div>
      }
    >
      {story.paragraphs.map((paragraph, index) => (
        <StoryParagraph key={index}>{paragraph}</StoryParagraph>
      ))}
    </StoryReader>
  );
}
