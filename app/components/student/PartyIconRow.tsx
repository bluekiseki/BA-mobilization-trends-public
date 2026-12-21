import { SheetIcon } from '~/components/common/SheetIcon';
import type { ReportStudentData } from '~/types/raidReport';

/** Small student icons of one party, named on hover. */
export function PartyIconRow({ ids, studentData }: { ids: number[]; studentData: ReportStudentData }) {
  return (
    <span className="flex flex-wrap gap-0.5">
      {ids.map((id) => (
        <span key={id} className="size-6 overflow-hidden rounded-sm bg-neutral-200 dark:bg-neutral-700" title={studentData[id]?.Name}>
          <SheetIcon sheet="student" id={id} alt={studentData[id]?.Name ?? ''} />
        </span>
      ))}
    </span>
  );
}
