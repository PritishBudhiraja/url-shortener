interface PageHeaderProps {
  readonly title: string;
  readonly description: string;
  readonly eyebrow?: string;
}

export function PageHeader({ title, description, eyebrow }: PageHeaderProps): React.ReactElement {
  return (
    <header className="space-y-3 border-b border-border pb-8">
      {eyebrow ? (
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
          {eyebrow}
        </p>
      ) : null}
      <h1 className="font-serif text-3xl leading-tight text-foreground md:text-[2.5rem]">
        {title}
      </h1>
      <p className="max-w-2xl text-[15px] leading-7 text-muted-foreground">{description}</p>
    </header>
  );
}
