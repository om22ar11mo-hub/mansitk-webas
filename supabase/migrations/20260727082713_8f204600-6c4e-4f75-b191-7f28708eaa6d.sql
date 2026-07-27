ALTER TABLE public.youtube_links ADD COLUMN IF NOT EXISTS icon_url text;
ALTER TABLE public.announcements ADD COLUMN IF NOT EXISTS image_url text;