-- Own classes with join codes. Run once in Supabase SQL Editor after schema.sql.
-- Non-destructive and safe to re-run.
BEGIN;

ALTER TABLE public.academic_classes
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE public.academic_classes ALTER COLUMN branch_id DROP NOT NULL;

-- Codes live apart from classes so they cannot be listed. No grants: RPC access only.
CREATE TABLE IF NOT EXISTS public.class_codes (
  class_id UUID PRIMARY KEY REFERENCES public.academic_classes(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE
);
ALTER TABLE public.class_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_codes FROM anon, authenticated;

-- College (admin) classes are also joined by code.
CREATE OR REPLACE FUNCTION public.add_college_class_code()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT NEW.is_private THEN
    INSERT INTO public.class_codes (class_id, code)
    VALUES (NEW.id, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)))
    ON CONFLICT (class_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_college_class_code ON public.academic_classes;
CREATE TRIGGER trg_college_class_code AFTER INSERT ON public.academic_classes
  FOR EACH ROW EXECUTE FUNCTION public.add_college_class_code();
INSERT INTO public.class_codes (class_id, code)
  SELECT id, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  FROM public.academic_classes WHERE NOT is_private
  ON CONFLICT (class_id) DO NOTHING;

-- True when the signed-in user already belongs to a college class.
CREATE OR REPLACE FUNCTION public.in_college_class()
RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p JOIN public.academic_classes c ON c.id = p.class_id
    WHERE p.id = auth.uid() AND NOT c.is_private
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_class(p_class UUID)
RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.academic_classes WHERE id = p_class AND owner_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.my_class_id()
RETURNS UUID LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT class_id FROM public.profiles WHERE id = auth.uid();
$$;

DROP POLICY IF EXISTS "classes_select_authenticated" ON public.academic_classes;
CREATE POLICY "classes_select_authenticated" ON public.academic_classes
  FOR SELECT TO authenticated
  USING (
    (NOT is_private AND public.in_college_class())
    OR owner_id = auth.uid() OR id = public.my_class_id() OR public.is_admin()
  );

DROP POLICY IF EXISTS "subjects_owner_write" ON public.subjects;
CREATE POLICY "subjects_owner_write" ON public.subjects FOR ALL TO authenticated
  USING (public.owns_class(class_id)) WITH CHECK (public.owns_class(class_id));

DROP POLICY IF EXISTS "timetable_owner_write" ON public.timetable;
CREATE POLICY "timetable_owner_write" ON public.timetable FOR ALL TO authenticated
  USING (public.owns_class(class_id))
  WITH CHECK (
    public.owns_class(class_id)
    AND EXISTS (SELECT 1 FROM public.subjects s
                WHERE s.id = timetable.subject_id AND s.class_id = timetable.class_id)
  );

-- Direct changes are limited to college students switching college classes (and admins).
-- Everyone else goes through join_class / create_class.
CREATE OR REPLACE FUNCTION public.guard_private_class()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user = 'authenticated'
     AND NEW.class_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.class_id IS DISTINCT FROM OLD.class_id)
     AND NOT public.is_admin()
     AND NOT (
       public.in_college_class()
       AND EXISTS (SELECT 1 FROM public.academic_classes c WHERE c.id = NEW.class_id AND NOT c.is_private)
     )
  THEN
    RAISE EXCEPTION 'Use the class code to join this class.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_private_class ON public.profiles;
CREATE TRIGGER trg_guard_private_class BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_private_class();

CREATE OR REPLACE FUNCTION public.create_class(p_title TEXT, p_start_date DATE)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_class UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF length(trim(coalesce(p_title, ''))) NOT BETWEEN 3 AND 60 THEN
    RAISE EXCEPTION 'Class name must be 3 to 60 characters.';
  END IF;
  IF p_start_date IS NULL OR p_start_date > CURRENT_DATE + 180 OR p_start_date < CURRENT_DATE - 365 THEN
    RAISE EXCEPTION 'Choose a start date within the last year or next 6 months.';
  END IF;
  IF (SELECT count(*) FROM public.academic_classes WHERE owner_id = v_uid) >= 5 THEN
    RAISE EXCEPTION 'You can create up to 5 classes.';
  END IF;

  INSERT INTO public.academic_classes
    (branch_id, academic_year, year_of_study, semester, section, semester_start_date, owner_id, is_private, title)
  VALUES (NULL, '', 1, 1, 'A', p_start_date, v_uid, true, trim(p_title))
  RETURNING id INTO v_class;

  INSERT INTO public.class_codes (class_id, code)
  VALUES (v_class, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)));

  UPDATE public.profiles SET class_id = v_class, branch_id = NULL WHERE id = v_uid;
  RETURN v_class;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_class(p_code TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_class UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT class_id INTO v_class FROM public.class_codes WHERE code = upper(trim(p_code));
  IF v_class IS NULL THEN RAISE EXCEPTION 'No class found for this code.'; END IF;
  UPDATE public.profiles
  SET class_id = v_class,
      branch_id = (SELECT branch_id FROM public.academic_classes WHERE id = v_class)
  WHERE id = auth.uid();
  RETURN v_class;
END;
$$;

-- Members (and the owner) can read the code of their class to share it.
CREATE OR REPLACE FUNCTION public.get_class_code(p_class UUID)
RETURNS TEXT LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT code FROM public.class_codes
  WHERE class_id = p_class
    AND (p_class = public.my_class_id() OR public.owns_class(p_class) OR public.is_admin());
$$;

REVOKE ALL ON FUNCTION public.create_class(TEXT, DATE), public.join_class(TEXT), public.get_class_code(UUID) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_class(TEXT, DATE), public.join_class(TEXT), public.get_class_code(UUID),
  public.owns_class(UUID), public.my_class_id(), public.in_college_class() TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
