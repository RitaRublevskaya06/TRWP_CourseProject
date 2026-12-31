export default function CheckList({ options, selected, onChange, idKey, labelKey }) {
  const chosen = new Set((selected || []).map((id) => Number(id)));

  function toggle(id) {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
  }

  if (!options.length) return <p>Список пока пуст. Обновите страницу после входа.</p>;
  return (
    <div className="checks">
      {options.map((option) => {
        const id = Number(option[idKey]);
        return (
          <label key={id}>
            <input type="checkbox" checked={chosen.has(id)} onChange={() => toggle(id)} />
            <span>{option[labelKey]}</span>
          </label>
        );
      })}
    </div>
  );
}
