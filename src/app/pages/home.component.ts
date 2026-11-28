import { Component, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { NavbarComponent } from '../components/navbar.component';
import { HeroComponent } from '../components/hero.component';
import { AboutComponent } from '../components/about.component';
import { ExperienceComponent } from '../components/experience.component';
import { ProjectsComponent } from '../components/projects.component';
import { PricingComponent } from '../components/pricing.component';
import { ContactComponent } from '../components/contact.component';
import { FooterComponent } from '../components/footer.component';

@Component({
  selector: 'app-home',
  imports: [
    NavbarComponent,
    HeroComponent,
    AboutComponent,
    ExperienceComponent,
    ProjectsComponent,
    PricingComponent,
    ContactComponent,
    FooterComponent,
  ],
  template: `
    @if (portfolio.loaded()) {
      <app-navbar />
      <main>
        <app-hero />
        <app-about />
        <app-experience />
        <app-projects />
        <app-pricing />
        <app-contact />
      </main>
      <app-footer />
    }
  `,
})
export class HomeComponent {
  readonly portfolio = inject(PortfolioService);
}
