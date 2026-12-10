import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface FaqItem {
  question: string;
  answer: string;
}

export const FaqSection: React.FC = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const faqs: FaqItem[] = [
    {
      question: 'Preciso fornecer a senha da minha conta?',
      answer:
        'Não. Nunca solicitamos senha, login ou qualquer dado de acesso. Para realizar a entrega, basta informar o seu @usuario ou colar o link público da publicação ou vídeo.',
    },
    {
      question: 'Em quanto tempo meu pedido começa a ser entregue?',
      answer:
        'A liberação é automática após a confirmação do Pix (geralmente em segundos). Pacotes menores costumam iniciar entre 3 e 15 minutos; pacotes maiores são enviados de forma gradual para maior naturalidade.',
    },
    {
      question: 'Existe garantia de reposição se houver alguma queda?',
      answer:
        'Sim. Todos os pacotes contam com garantia de reposição de 30 dias. Caso note qualquer oscilação nesse período, acione nosso suporte pelo WhatsApp para reposição sem custo adicional.',
    },
    {
      question: 'Meu perfil precisa estar em modo público?',
      answer:
        'Sim. Durante a entrega, o perfil precisa estar configurado como público para receber novos seguidores, curtidas ou visualizações. Após a conclusão, você pode voltar para privado se preferir.',
    },
    {
      question: 'Minha conta corre risco de bloqueio?',
      answer:
        'Não. Como não pedimos senha nem acesso à conta, o envio é feito de forma externa e cadenciada, seguindo padrões seguros de entrega.',
    },
    {
      question: 'Como funciona o pagamento via Pix?',
      answer:
        'Ao clicar em "Comprar agora", geramos na hora um QR Code e o código Pix Copia e Cola para o seu pedido, sem taxas extras e disponível 24h por dia.',
    },
  ];

  const toggleFaq = (index: number) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  return (
    <section id="faq" className="py-12 sm:py-16 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="mb-7">
        <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
          Perguntas frequentes
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Dúvidas principais sobre prazo, garantia, reposição e pagamento via Pix.
        </p>
      </div>

      <div className="space-y-2.5">
        {faqs.map((faq, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div
              key={faq.question}
              className={`rounded-xl transition-colors border ${
                isOpen
                  ? 'bg-[#0F1424] border-purple-500/40'
                  : 'bg-[#0D1220] border-slate-800/80 hover:border-slate-700'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleFaq(idx)}
                className="w-full flex items-center justify-between gap-4 p-4 text-left cursor-pointer rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                aria-expanded={isOpen}
              >
                <span className="text-sm sm:text-base font-semibold text-white">
                  {faq.question}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0 ${
                    isOpen ? 'rotate-180 text-purple-300' : ''
                  }`}
                />
              </button>

              {isOpen && (
                <div className="px-4 pb-4 text-xs sm:text-sm text-slate-300 leading-relaxed border-t border-slate-800/70">
                  <p className="pt-3">{faq.answer}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
