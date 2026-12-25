-- Colleges, and student-created classes. Run once after schema.sql. Non-destructive, safe to re-run.
BEGIN;

CREATE TABLE IF NOT EXISTS public.colleges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 3 AND 100),
  is_official BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS colleges_name_unique ON public.colleges (lower(trim(name)));
CREATE UNIQUE INDEX IF NOT EXISTS colleges_one_official ON public.colleges (is_official) WHERE is_official;

INSERT INTO public.colleges (name, is_official)
SELECT 'JNTUA College of Engineering Kalikiri', true
WHERE NOT EXISTS (SELECT 1 FROM public.colleges WHERE is_official);

CREATE OR REPLACE FUNCTION public.official_college_id()
RETURNS UUID LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT id FROM public.colleges WHERE is_official;
$$;

ALTER TABLE public.academic_classes
  ADD COLUMN IF NOT EXISTS college_id UUID REFERENCES public.colleges(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS title TEXT;
UPDATE public.academic_classes SET college_id = public.official_college_id() WHERE college_id IS NULL;
ALTER TABLE public.academic_classes
  ALTER COLUMN college_id SET DEFAULT public.official_college_id(),
  ALTER COLUMN college_id SET NOT NULL,
  ALTER COLUMN branch_id DROP NOT NULL;
ALTER TABLE public.academic_classes DROP CONSTRAINT IF EXISTS academic_classes_unique;
ALTER TABLE public.academic_classes ADD CONSTRAINT academic_classes_unique
  UNIQUE (college_id, branch_id, academic_year, semester, section);
CREATE UNIQUE INDEX IF NOT EXISTS academic_classes_title_unique
  ON public.academic_classes (college_id, lower(title)) WHERE title IS NOT NULL;

ALTER TABLE public.colleges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "colleges_select_authenticated" ON public.colleges;
CREATE POLICY "colleges_select_authenticated" ON public.colleges FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "colleges_admin_write" ON public.colleges;
CREATE POLICY "colleges_admin_write" ON public.colleges FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.colleges TO authenticated;

CREATE OR REPLACE FUNCTION public.owns_class(p_class UUID)
RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.academic_classes WHERE id = p_class AND owner_id = auth.uid());
$$;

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

-- A student adds a college that is not listed yet.
CREATE OR REPLACE FUNCTION public.add_college(p_name TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name TEXT := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT id INTO v_id FROM public.colleges WHERE lower(trim(name)) = lower(v_name);
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  IF length(v_name) NOT BETWEEN 3 AND 100 THEN RAISE EXCEPTION 'College name must be 3 to 100 characters.'; END IF;
  IF (SELECT count(*) FROM public.colleges WHERE created_by = auth.uid()) >= 3 AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'You can add up to 3 colleges.';
  END IF;
  INSERT INTO public.colleges (name, created_by) VALUES (v_name, auth.uid()) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- A student of another college creates a class that their classmates can select.
DROP FUNCTION IF EXISTS public.create_class(UUID, TEXT, DATE);
CREATE OR REPLACE FUNCTION public.create_class(
  p_college UUID, p_branch UUID, p_semester INT, p_section TEXT, p_start_date DATE
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_section TEXT := upper(trim(coalesce(p_section, '')));
  v_class UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.colleges WHERE id = p_college AND NOT is_official) THEN
    RAISE EXCEPTION 'Classes of this college are set by the admin.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.branches WHERE id = p_branch) THEN
    RAISE EXCEPTION 'Select a branch.';
  END IF;
  IF p_semester IS NULL OR p_semester NOT BETWEEN 1 AND 8 THEN RAISE EXCEPTION 'Select a semester.'; END IF;
  IF length(v_section) NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Select a section.'; END IF;
  IF p_start_date IS NULL OR p_start_date > CURRENT_DATE + 180 OR p_start_date < CURRENT_DATE - 365 THEN
    RAISE EXCEPTION 'Choose a start date within the last year or next 6 months.';
  END IF;
  IF (SELECT count(*) FROM public.academic_classes WHERE owner_id = v_uid) >= 5 THEN
    RAISE EXCEPTION 'You can create up to 5 classes.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.academic_classes
             WHERE college_id = p_college AND branch_id = p_branch
               AND semester = p_semester AND section = v_section) THEN
    RAISE EXCEPTION 'This class already exists. Select it again.';
  END IF;

  INSERT INTO public.academic_classes
    (college_id, branch_id, academic_year, year_of_study, semester, section, semester_start_date, owner_id)
  VALUES (p_college, p_branch, '', (p_semester + 1) / 2, p_semester, v_section, p_start_date, v_uid)
  RETURNING id INTO v_class;

  UPDATE public.profiles SET class_id = v_class, branch_id = p_branch WHERE id = v_uid;
  RETURN v_class;
END;
$$;

-- A student adds a branch that is not listed yet; it stays in the list for everyone.
ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.add_branch(p_name TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name TEXT := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_code TEXT;
  v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT id INTO v_id FROM public.branches
  WHERE lower(name) = lower(v_name) OR lower(code) = lower(v_name) LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  IF length(v_name) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'Branch name must be 2 to 60 characters.'; END IF;
  IF (SELECT count(*) FROM public.branches WHERE created_by = auth.uid()) >= 5 AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'You can add up to 5 branches.';
  END IF;

  -- Short code: the name itself when short, otherwise its initials.
  IF length(v_name) <= 10 THEN
    v_code := upper(v_name);
  ELSE
    SELECT upper(string_agg(left(word, 1), '' ORDER BY n)) INTO v_code
    FROM regexp_split_to_table(v_name, ' ') WITH ORDINALITY AS w(word, n)
    WHERE lower(word) NOT IN ('and', '&', 'of');
    IF length(v_code) < 2 THEN v_code := upper(left(v_name, 10)); END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.branches WHERE upper(code) = v_code) THEN
    v_code := left(v_code, 6) || '-' || upper(substr(md5(lower(v_name)), 1, 3));
  END IF;

  INSERT INTO public.branches (code, name, created_by) VALUES (v_code, v_name, auth.uid())
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.add_branch(TEXT) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.add_branch(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.add_college(TEXT), public.create_class(UUID, UUID, INT, TEXT, DATE),
  public.owns_class(UUID), public.official_college_id() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.add_college(TEXT), public.create_class(UUID, UUID, INT, TEXT, DATE),
  public.owns_class(UUID), public.official_college_id() TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
