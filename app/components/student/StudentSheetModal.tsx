// app/components/planner/StudentGrowth/StudentSheetModal.tsx
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';

import { CombatStylePortrait } from '~/components/student/CombatStylePortrait';
import { useDialogKeys } from '~/hooks/useDialogKeys';
import { IconButton } from '~/components/ui/IconButton';

// --- Shared modal shell for the "students related to this item" popups (gift / furniture / opart).
// Bottom sheet on mobile, centered popup on desktop. ---

export function StudentSheetModal({ icon, title, onClose, children }: { icon: ReactNode; title: ReactNode; onClose: () => void; children: ReactNode }) {
  useDialogKeys(true, onClose);
  const { t: t_ui } = useTranslation('ui');
  return (
    <div className="fixed inset-0 z-51 flex items-end sm:items-center justify-center" onMouseDown={onClose}>
      <div className="absolute inset-0 bg-black/30 dark:bg-black/50 backdrop-blur-[2px]" />
      <div
        className="relative w-full sm:w-80 max-h-[70vh] sm:max-h-120 bg-white dark:bg-neutral-900 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Handle bar (mobile) */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-8 h-1 rounded-full bg-neutral-300 dark:bg-neutral-700" />
        </div>

        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
          <div className="relative w-10 h-10 bg-neutral-50 dark:bg-neutral-800 rounded-lg flex items-center justify-center shrink-0 overflow-hidden">{icon}</div>
          <div className="flex-1 min-w-0">{title}</div>
          <IconButton onClick={onClose} label={t_ui('close')}>
            ✕
          </IconButton>
        </div>

        <div className="overflow-y-auto custom-scrollbar px-3 py-3">{children}</div>
      </div>
    </div>
  );
}

// --- Shared round student avatar with name tooltip ---

export function StudentPortraitAvatar({ studentId, name }: { studentId: number; name: string }) {
  return (
    // 'click' lets touch screens, which cannot hover, show the name with a tap.
    <Tooltip placement="top" overlay={<span className="text-xs font-medium">{name}</span>} mouseEnterDelay={0.1} trigger={['hover', 'click']}>
      <div className="w-10 h-10 rounded-full overflow-hidden bg-neutral-200 dark:bg-neutral-700 ring-2 ring-white dark:ring-neutral-800">
        <CombatStylePortrait studentId={studentId} alt={name} />
      </div>
    </Tooltip>
  );
}

export function StudentPortraitList({ students, emptyMessage }: { students: { studentId: number; name: string }[]; emptyMessage: string }) {
  return students.length === 0 ? (
    <p className="text-center text-sm text-neutral-400 py-8">{emptyMessage}</p>
  ) : (
    <div className="flex flex-wrap gap-1.5">
      {students.map((student) => (
        <StudentPortraitAvatar key={student.studentId} studentId={student.studentId} name={student.name} />
      ))}
    </div>
  );
}
