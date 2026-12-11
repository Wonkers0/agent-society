do $migration$
declare
  definition text := pg_get_functiondef('public.decay()'::regprocedure);
  previous constant text := 'when ''drought'' then v_g := v_g / 2;';
begin
  if strpos(definition, previous) = 0 then
    raise exception 'Drought rounding: expected grain adjustment not found in public.decay()';
  end if;
  execute replace(definition, previous, 'when ''drought'' then v_g := (v_g + 1) / 2;');
end $migration$;
