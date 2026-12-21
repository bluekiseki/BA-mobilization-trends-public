// app/components/planner/StudentGrowth/FurnitureStudentSheet.tsx
import { useTranslation } from 'react-i18next';
import { RiSofaLine } from 'react-icons/ri';

import type { EventData, IconData } from '~/types/plannerData';
import { ItemIconView } from '../item/ItemIconView';
import type { FurnitureStudentEntry } from '../../utils/student/furnitureInteractionList';
import { StudentPortraitList, StudentSheetModal } from './StudentSheetModal';
import { dedupeCombatStyleForms } from '~/utils/combatStyle';

export const FurnitureStudentSheet = ({
  furnitureId,
  students,
  eventData,
  iconData,
  onClose,
}: {
  furnitureId: string;
  students: FurnitureStudentEntry[];
  eventData: EventData;
  iconData: IconData;
  onClose: () => void;
}) => {
  const { t } = useTranslation('planner');

  return (
    <StudentSheetModal
      onClose={onClose}
      icon={<ItemIconView type="Furniture" itemId={furnitureId} amount={0} size={11} eventData={eventData} iconData={iconData} />}
      title={
        <p className="text-xs font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-1">
          <RiSofaLine size={12} />
          {t('affectionTab.furnitureIndex.studentsWhoInteract')}
        </p>
      }
    >
      <StudentPortraitList
        students={dedupeCombatStyleForms(
          students.map((student) => ({ studentId: Number(student.id), name: student.name })),
          (student) => student.studentId,
        )}
        emptyMessage={t('affectionTab.furnitureIndex.noStudents')}
      />
    </StudentSheetModal>
  );
};
