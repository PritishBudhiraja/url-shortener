export function confirmDelete(code: string): boolean {
  return window.confirm(`Delete ${code}?`);
}

export function confirmClearDemoData(): boolean {
  return window.confirm('Remove all demo data? Your own URLs will be kept.');
}
