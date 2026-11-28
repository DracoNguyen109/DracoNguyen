import { Component, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { NavbarComponent } from '../components/navbar.component';
import { HeroComponent } from '../components/hero.component';
import { AboutComponent } from '../components/about.component';
import { SkillsComponent } from '../components/skills.component';
import { ProjectsComponent } from '../components/projects.component';
import { ContactComponent } from '../components/contact.component';
import { FooterComponent } from '../components/footer.component';

@Component({
  selector: 'app-home',
  imports: [
    NavbarComponent,
    HeroComponent,
    AboutComponent,
    SkillsComponent,
    ProjectsComponent,
    ContactComponent,
    FooterComponent,
  ],
  template: `
    @if (portfolio.loaded()) {
      <app-navbar />
      <main>
        <app-hero />
        <app-about />
        <app-skills />
        <app-projects />
        <app-contact />
      </main>
      <app-footer />
    }
  `,
})
export class HomeComponent {
  readonly portfolio = inject(PortfolioService);
}
