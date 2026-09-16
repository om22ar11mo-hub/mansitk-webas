CREATE OR REPLACE FUNCTION public.increment_book_view(_book_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.books SET view_count = view_count + 1 WHERE id = _book_id;
$$;

CREATE OR REPLACE FUNCTION public.increment_book_download(_book_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.books SET download_count = download_count + 1 WHERE id = _book_id;
$$;

REVOKE ALL ON FUNCTION public.increment_book_view(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.increment_book_download(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_book_view(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_book_download(uuid) TO authenticated;