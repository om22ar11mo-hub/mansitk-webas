// PostgREST بيرجّع 1000 صف كحد أقصى في الطلب الواحد من غير ما يقول.
// الدالة دي بتلف على الصفحات بـrange لحد ما الجدول يخلص.
export async function fetchAllRows<T>(build: () => any, pageSize = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build().range(from, from + pageSize - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return out;
}
