
CREATE POLICY "books read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'books');
CREATE POLICY "books admin insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'books' AND public.is_admin());
CREATE POLICY "books admin delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'books' AND public.is_admin());

CREATE POLICY "avatars read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'avatars');
CREATE POLICY "avatars own insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatars own update" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatars own delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
