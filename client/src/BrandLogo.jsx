function BrandLogo({ inverse = false }) {
  return (
    <span className="brand-logo" aria-label="NaGotcha!">
      <img alt="" className="brand-logo__image" src="/nagotcha-logo.png" />
      <span className={inverse ? 'brand-logo__name brand-logo__name--inverse' : 'brand-logo__name'}>NaGotcha!</span>
    </span>
  )
}

export { BrandLogo }
