import React from 'react';
import { Lock, Zap, RefreshCw, Star, ShieldCheck, HeartHandshake } from 'lucide-react';

export const SocialProofAndTrust: React.FC = () => {
  const pillars = [
    {
      icon: Lock,
      title: '100% Sem Senha',
      description:
        'Nunca pedimos senha ou acesso. Basta informar o @usuário ou link com o perfil em modo público.',
    },
    {
      icon: Zap,
      title: 'Início em Minutos',
      description:
        'Após a aprovação instantânea do Pix, o pedido entra automaticamente na fila 24 horas por dia.',
    },
    {
      icon: RefreshCw,
      title: '30 Dias de Reposição',
      description:
        'Se houver oscilação nas métricas durante 30 dias, repomos sem cobrança extra.',
    },
    {
      icon: ShieldCheck,
      title: 'Perfis Reais & Ativos',
      description:
        'Entrega segura e gradual com alta retenção, sem comprometer a conta.',
    },
  ];

  const testimonials = [
    {
      name: 'Mariana Duarte',
      handle: '@marianaduarte_arq',
      role: 'Arquiteta · Escritório próprio',
      category: 'Seguidores',
      content:
        'Comprei 1.000 seguidores para dar mais credibilidade ao perfil do meu escritório. O Pix aprovou na hora, em menos de 10 minutos começou a entrar e não pediram senha.',
      stars: 5,
      gain: '+1.000 seguidores',
    },
    {
      name: 'Lucas Ferreira',
      handle: '@lucasf_cortes',
      role: 'Criador de conteúdo',
      category: 'Views',
      content:
        'Usei o pacote de views em um vídeo recém-postado. Em menos de 15 minutos entregou mais de 10 mil visualizações e ajudou no alcance orgânico do perfil.',
      stars: 5,
      gain: '+10.000 views',
    },
    {
      name: 'Dr. Roberto Mendes',
      handle: '@clinicavita.saude',
      role: 'Diretor · Clínica Vita Saúde',
      category: 'Curtidas',
      content:
        'Usamos pacotes de curtidas e views em publicações educativas da clínica. Os posts passaram a transmitir mais confiança para novos pacientes.',
      stars: 5,
      gain: '+2.500 curtidas',
    },
  ];

  return (
    <section
      id="garantia"
      className="py-12 sm:py-16 bg-[#070B14] border-y border-slate-800/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight text-balance">
              Garantia, segurança e reposição
            </h2>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Pagamento rápido via Pix, entrega automática e acompanhamento pelo WhatsApp antes e depois do pedido.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 whitespace-nowrap shrink-0">
            <HeartHandshake className="w-4 h-4 text-purple-400 shrink-0" />
            <span>Suporte humano no WhatsApp</span>
          </div>
        </div>

        {/* 4 Security & Guarantee Pillars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {pillars.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-5 rounded-xl bg-[#0D1220] border border-slate-800/80"
              >
                <Icon className="w-5 h-5 text-purple-400 mb-3" />
                <h3 className="text-sm font-bold text-white mb-1">{item.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>

        {/* Compact Quantitative Proof Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 py-6 px-5 rounded-xl bg-[#0D1220] border border-slate-800/80 text-center">
          <div>
            <div className="text-xl sm:text-2xl font-extrabold text-white font-mono tabular-nums">
              +45.000
            </div>
            <div className="text-xs text-slate-400 mt-0.5">Pedidos concluídos</div>
          </div>

          <div>
            <div className="text-xl sm:text-2xl font-extrabold text-emerald-400 font-mono tabular-nums">
              99,8%
            </div>
            <div className="text-xs text-slate-400 mt-0.5">Satisfação de clientes</div>
          </div>

          <div>
            <div className="text-xl sm:text-2xl font-extrabold text-white font-mono tabular-nums inline-flex items-center justify-center gap-1">
              <span>4,9</span>
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
            </div>
            <div className="text-xs text-slate-400 mt-0.5">Avaliação média</div>
          </div>

          <div>
            <div className="text-xl sm:text-2xl font-extrabold text-purple-300 font-mono tabular-nums">
              30 dias
            </div>
            <div className="text-xs text-slate-400 mt-0.5">Garantia de reposição</div>
          </div>
        </div>

        {/* Testimonials */}
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight mb-5">
            Avaliações de clientes
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {testimonials.map((item) => (
              <div
                key={item.handle}
                className="p-5 rounded-xl bg-[#0D1220] border border-slate-800/80 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div
                      className="flex text-amber-400"
                      aria-label={`${item.stars} de 5 estrelas`}
                    >
                      {[...Array(item.stars)].map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-amber-400" />
                      ))}
                    </div>
                    <span className="text-xs text-slate-400 font-medium whitespace-nowrap">
                      <span className="text-emerald-400 font-mono tabular-nums">
                        {item.gain}
                      </span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-600">·</span>
                      <span>{item.category}</span>
                    </span>
                  </div>

                  <p className="text-sm text-slate-300 leading-relaxed">
                    "{item.content}"
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-800/80">
                  <div className="text-sm font-semibold text-white">{item.name}</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    <span className="text-purple-400 font-mono">{item.handle}</span>
                    <span aria-hidden="true" className="mx-1.5 text-slate-600">·</span>
                    <span>{item.role}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
