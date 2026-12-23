import type { TripSummary } from '../../lib/trips';
import { cx, Field, FieldRow, inputClass } from '../ui';

/** The fields of a trip, for making or editing one. */
export function TripFields({ trip }: { trip?: TripSummary }) {
  const field = cx('w-full min-w-0', inputClass);
  return (
    <>
      <Field>
        Name
        <input
          name="name"
          required
          maxLength={120}
          autoComplete="off"
          defaultValue={trip?.name}
          placeholder="Houston · Acme onsite"
          className={field}
        />
      </Field>
      <Field>
        Purpose
        <input
          name="purpose"
          maxLength={500}
          autoComplete="off"
          defaultValue={trip?.purpose ?? ''}
          placeholder="Client onsite"
          className={field}
        />
      </Field>
      <Field>
        Where
        <input
          name="primaryCity"
          maxLength={120}
          autoComplete="off"
          defaultValue={trip?.primaryCity ?? ''}
          placeholder="Houston"
          className={field}
        />
      </Field>
      <FieldRow>
        <Field>
          First day
          <input
            name="startDate"
            type="date"
            required
            defaultValue={trip?.startDate}
            className={field}
          />
        </Field>
        <Field>
          Last day
          <input
            name="endDate"
            type="date"
            required
            defaultValue={trip?.endDate}
            className={field}
          />
        </Field>
      </FieldRow>
    </>
  );
}
