import { useEffect, useState } from 'react';
import {
  Bookmark, ChevronLeft, ChevronRight, Grid3x3, Heart, Layers, MessageCircle, MoreHorizontal, Clapperboard, Send, X, Volume2, Music2, ArrowUpDown, Pencil, Upload, Eye, EyeOff,
} from 'lucide-react';
import { addItem, saveFile, setConfig, updateItem, useCol, useConfig } from '../data/store';
import type { FileRef, FormatoPost, Postagem } from '../data/types';
import { FORMATOS } from '../lib/constants';
import { PageHeader, Field, Modal, useFileUrl, toast } from '../components/ui';
import { PostModal, novaPostagem, PROPORCAO_PADRAO } from './Postagens';

const RATIO: Record<Postagem['proporcao'], number> = { '4:5': 4 / 5, '1:1': 1, '3:4': 3 / 4, '9:16': 9 / 16 };
const ALVO: Record<Postagem['proporcao'], string> = { '4:5': '1080 × 1350', '1:1': '1080 × 1080', '3:4': '1080 × 1440', '9:16': '1080 × 1920' };

/** Mídia (imagem ou vídeo) preenchendo uma caixa. */
function Media({ file, fit = 'cover', autoPlay = true }: { file?: FileRef; fit?: 'cover' | 'contain'; autoPlay?: boolean }) {
  const url = useFileUrl(file);
  if (!file || !url) return <div className="ig-ph" />;
  if (file.type.startsWith('video/'))
    return <video src={url} className="ig-media" style={{ objectFit: fit }} muted loop playsInline autoPlay={autoPlay} />;
  return <img src={url} className="ig-media" style={{ objectFit: fit }} alt="" draggable={false} />;
}

/** Verifica o tamanho real do arquivo e compara com a proporção escolhida. */
function useDimensoes(file?: FileRef) {
  const url = useFileUrl(file);
  const [dim, setDim] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    setDim(null);
    if (!url || !file) return;
    if (file.type.startsWith('video/')) {
      const v = document.createElement('video');
      v.onloadedmetadata = () => setDim({ w: v.videoWidth, h: v.videoHeight });
      v.src = url;
    } else {
      const i = new Image();
      i.onload = () => setDim({ w: i.naturalWidth, h: i.naturalHeight });
      i.src = url;
    }
  }, [url, file]);
  return dim;
}

function AvisoProporcao({ post }: { post: Postagem }) {
  const dim = useDimensoes(post.midias[0]);
  if (!dim) return null;
  const real = dim.w / dim.h;
  const alvo = RATIO[post.proporcao];
  const ok = Math.abs(real - alvo) < 0.02;
  return (
    <div className={`alert ${ok ? 'info' : ''}`} style={{ marginTop: 10 }}>
      <span>
        Arquivo: <b>{dim.w} × {dim.h}</b> px. Proporção escolhida: <b>{post.proporcao}</b> (ideal {ALVO[post.proporcao]}).{' '}
        {ok
          ? dim.w < 1080
            ? 'A proporção está certa, mas a resolução está baixa: use pelo menos 1080 px de largura.'
            : 'Tudo certo, não vai cortar.'
          : `A proporção não bate: o Instagram vai cortar ${real > alvo ? 'as laterais' : 'em cima e embaixo'}. A prévia abaixo mostra como fica.`}
      </span>
    </div>
  );
}

function Avatar({ size = 32, ring = false }: { size?: number; ring?: boolean }) {
  const cfg = useConfig();
  const url = useFileUrl(cfg.perfilInsta.foto);
  return (
    <span className={`ig-avatar ${ring ? 'ring' : ''}`} style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" /> : <span>{cfg.perfilInsta.nome.slice(0, 2).toUpperCase()}</span>}
    </span>
  );
}

function Legenda({ texto }: { texto: string }) {
  const cfg = useConfig();
  const [mais, setMais] = useState(false);
  const curta = texto.length > 125 && !mais;
  return (
    <p className="ig-caption">
      <b>{cfg.perfilInsta.usuario}</b> {curta ? texto.slice(0, 125).split('\n').slice(0, 2).join('\n') : texto}
      {curta && (
        <button className="ig-more" onClick={() => setMais(true)}>
          … mais
        </button>
      )}
    </p>
  );
}

/** Post do feed (imagem única ou carrossel). */
function FeedPost({ post }: { post: Postagem }) {
  const cfg = useConfig();
  const [i, setI] = useState(0);
  const n = post.midias.length;
  const ratio = RATIO[post.proporcao === '9:16' ? '4:5' : post.proporcao];
  return (
    <div className="ig-post">
      <div className="ig-post-head">
        <Avatar size={32} />
        <b>{cfg.perfilInsta.usuario}</b>
        <MoreHorizontal size={18} style={{ marginLeft: 'auto' }} />
      </div>
      <div className="ig-frame" style={{ aspectRatio: String(ratio) }}>
        <Media file={post.midias[i]} />
        {n > 1 && (
          <>
            <span className="ig-counter">
              {i + 1}/{n}
            </span>
            {i > 0 && (
              <button className="ig-nav left" onClick={() => setI(i - 1)} aria-label="Anterior">
                <ChevronLeft size={18} />
              </button>
            )}
            {i < n - 1 && (
              <button className="ig-nav right" onClick={() => setI(i + 1)} aria-label="Próxima">
                <ChevronRight size={18} />
              </button>
            )}
          </>
        )}
      </div>
      <div className="ig-actions">
        <Heart size={24} />
        <MessageCircle size={24} />
        <Send size={24} />
        {n > 1 && (
          <span className="ig-dots">
            {post.midias.map((_, k) => (
              <i key={k} className={k === i ? 'on' : ''} />
            ))}
          </span>
        )}
        <Bookmark size={24} style={{ marginLeft: 'auto' }} />
      </div>
      <div className="ig-post-body">
        <b>Curtido por fulano e outras pessoas</b>
        {post.legenda && <Legenda texto={post.legenda} />}
        <span className="ig-muted">Ver todos os comentários</span>
        <span className="ig-muted small">{post.data ? new Date(post.data + 'T12:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }) : 'Agora'}</span>
      </div>
    </div>
  );
}

/** Tela cheia 9:16 (Reels ou Story). */
function TelaVertical({ post, tipo, seguras, onPrev, onNext, idx, total }: { post: Postagem; tipo: 'reels' | 'story'; seguras: boolean; onPrev?: () => void; onNext?: () => void; idx?: number; total?: number }) {
  const cfg = useConfig();
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [post.id]);
  const n = post.midias.length;
  const prox = () => (i < n - 1 ? setI(i + 1) : onNext?.());
  const ant = () => (i > 0 ? setI(i - 1) : onPrev?.());
  return (
    <div className="ig-vertical">
      <Media file={post.midias[i]} />
      {seguras && (
        <>
          <div className="ig-safe top">Área coberta pelo perfil (evite texto aqui)</div>
          <div className={`ig-safe bottom ${tipo}`}>{tipo === 'story' ? 'Área da resposta/botões' : 'Área da legenda e áudio'}</div>
          {tipo === 'reels' && <div className="ig-safe side">Botões</div>}
        </>
      )}
      {tipo === 'story' ? (
        <>
          <div className="ig-story-bars">
            {Array.from({ length: Math.max(1, n) }).map((_, k) => (
              <i key={k} className={k < i ? 'full' : k === i ? 'cur' : ''} />
            ))}
          </div>
          <div className="ig-story-head">
            <Avatar size={30} />
            <b>{cfg.perfilInsta.usuario}</b>
            <span>2 h</span>
            <MoreHorizontal size={18} style={{ marginLeft: 'auto' }} />
            <X size={22} />
          </div>
          <div className="ig-tap left" onClick={ant} />
          <div className="ig-tap right" onClick={prox} />
          <div className="ig-story-foot">
            <span className="ig-reply">Enviar mensagem</span>
            <Heart size={24} />
            <Send size={24} />
          </div>
          {total !== undefined && total > 1 && (
            <span className="ig-story-idx">
              Story {(idx ?? 0) + 1} de {total}
            </span>
          )}
        </>
      ) : (
        <>
          <div className="ig-reels-top">
            <b>Reels</b>
          </div>
          <div className="ig-reels-side">
            <span>
              <Heart size={26} />
              <small>1.234</small>
            </span>
            <span>
              <MessageCircle size={26} />
              <small>56</small>
            </span>
            <span>
              <Send size={26} />
              <small>78</small>
            </span>
            <MoreHorizontal size={22} />
          </div>
          <div className="ig-reels-foot">
            <div className="row gap-s">
              <Avatar size={30} />
              <b>{cfg.perfilInsta.usuario}</b>
              <span className="ig-follow">Seguir</span>
            </div>
            {post.legenda && <p className="ig-reels-caption">{post.legenda.split('\n')[0].slice(0, 70)}{post.legenda.length > 70 ? '… mais' : ''}</p>}
            <span className="small">
              <Music2 size={12} /> Áudio original
            </span>
          </div>
          <Volume2 size={18} className="ig-vol" />
          {n > 1 && (
            <>
              <div className="ig-tap left" onClick={ant} />
              <div className="ig-tap right" onClick={prox} />
            </>
          )}
        </>
      )}
    </div>
  );
}

type Tela = 'perfil' | 'feed' | 'story' | 'reels';

export default function Simulador() {
  const cfg = useConfig();
  const todos = useCol('postagens');
  const posts = todos.filter((p) => p.noSimulador);
  const grade = posts.filter((p) => p.formato !== 'story').sort((a, b) => b.ordemGrade - a.ordemGrade);
  const stories = posts.filter((p) => p.formato === 'story').sort((a, b) => a.ordemGrade - b.ordemGrade);
  const reels = grade.filter((p) => p.formato === 'reels');

  const [tela, setTela] = useState<Tela>('perfil');
  const [aba, setAba] = useState<'grade' | 'reels'>('grade');
  const [atual, setAtual] = useState<string | null>(null);
  const [seguras, setSeguras] = useState(true);
  const [organizar, setOrganizar] = useState(false);
  const [editar, setEditar] = useState<Postagem | null>(null);
  const [perfil, setPerfil] = useState(false);
  const [novo, setNovo] = useState(false);

  const post = posts.find((p) => p.id === atual) ?? null;

  const abrir = (p: Postagem) => {
    setAtual(p.id);
    setTela(p.formato === 'story' ? 'story' : p.formato === 'reels' ? 'reels' : 'feed');
  };

  const mover = (p: Postagem, dir: -1 | 1) => {
    const idx = grade.findIndex((x) => x.id === p.id);
    const outro = grade[idx + dir];
    if (!outro) return;
    updateItem('postagens', p.id, { ordemGrade: outro.ordemGrade });
    updateItem('postagens', outro.id, { ordemGrade: p.ordemGrade });
  };

  const storyIdx = stories.findIndex((s) => s.id === atual);

  return (
    <>
      <PageHeader
        title="Simulador do Instagram"
        subtitle="Suba as artes e veja como ficam no perfil, no feed, no story e no reels, com as proporções reais."
        actions={
          <button className="btn primary" onClick={() => setNovo(true)}>
            <Upload size={16} /> Testar arte
          </button>
        }
      />

      <div className="sim-layout">
        <div className="sim-side">
          <div className="card">
            <h3 className="mb">Ver como</h3>
            <div className="col gap-s">
              <button className={`btn ${tela === 'perfil' ? 'primary' : ''}`} onClick={() => setTela('perfil')}>
                <Grid3x3 size={16} /> Perfil (grade)
              </button>
              <button className={`btn ${tela === 'feed' ? 'primary' : ''}`} onClick={() => setTela('feed')}>
                <Layers size={16} /> Feed (rolagem)
              </button>
              <button
                className={`btn ${tela === 'story' ? 'primary' : ''}`}
                disabled={!stories.length}
                onClick={() => {
                  setAtual(stories[0]?.id ?? null);
                  setTela('story');
                }}
              >
                Stories ({stories.length})
              </button>
              <button
                className={`btn ${tela === 'reels' ? 'primary' : ''}`}
                disabled={!reels.length}
                onClick={() => {
                  setAtual(reels[0]?.id ?? null);
                  setTela('reels');
                }}
              >
                <Clapperboard size={16} /> Reels ({reels.length})
              </button>
            </div>
            <div className="col gap-s mt">
              <button className="btn small" onClick={() => setSeguras(!seguras)}>
                {seguras ? <EyeOff size={14} /> : <Eye size={14} />} {seguras ? 'Esconder' : 'Mostrar'} áreas cobertas
              </button>
              {tela === 'perfil' && (
                <button className={`btn small ${organizar ? 'primary' : ''}`} onClick={() => setOrganizar(!organizar)}>
                  <ArrowUpDown size={14} /> {organizar ? 'Terminar de organizar' : 'Organizar a grade'}
                </button>
              )}
              <button className="btn small" onClick={() => setPerfil(true)}>
                <Pencil size={14} /> Editar perfil simulado
              </button>
              {post && tela !== 'perfil' && (
                <button className="btn small" onClick={() => setEditar(post)}>
                  <Pencil size={14} /> Editar esta postagem
                </button>
              )}
            </div>
          </div>
          {post && tela !== 'perfil' && <AvisoProporcao post={post} />}
        </div>
        <div className="sim-tips">
          <div className="card small muted">
            <b>Tamanhos certos (2026)</b>
            <ul style={{ paddingLeft: 18, margin: '6px 0 0' }}>
              <li>Feed e carrossel: 1080 × 1350 (4:5). Também aceita 3:4 (1080 × 1440) e 1:1.</li>
              <li>A grade do perfil mostra tudo em 3:4: deixe o principal no centro.</li>
              <li>Story e Reels: 1080 × 1920 (9:16). Deixe uns 250 px livres em cima e embaixo.</li>
              <li>Carrossel: a 1ª imagem define o formato de todas.</li>
            </ul>
            <p className="mt">
              Fonte:{' '}
              <a href="https://buffer.com/pt/resources/tamanho-imagem-instagram" target="_blank" rel="noreferrer">
                Buffer, mar/2026
              </a>
            </p>
          </div>
        </div>

        <div className="phone">
          <div className={`phone-screen ${tela === 'story' || tela === 'reels' ? 'vertical' : ''}`}>
            {tela === 'perfil' && (
              <div className="ig-profile">
                <div className="ig-topbar">
                  <b>{cfg.perfilInsta.usuario}</b>
                </div>
                <div className="ig-prof-head">
                  <Avatar size={78} ring={stories.length > 0} />
                  <div className="ig-prof-stats">
                    <b>{cfg.perfilInsta.nome}</b>
                    <div className="row">
                      <span>
                        <b>{grade.length}</b>
                        <small>posts</small>
                      </span>
                      <span>
                        <b>{cfg.perfilInsta.seguidores}</b>
                        <small>seguidores</small>
                      </span>
                      <span>
                        <b>{cfg.perfilInsta.seguindo}</b>
                        <small>seguindo</small>
                      </span>
                    </div>
                  </div>
                </div>
                <p className="ig-bio">{cfg.perfilInsta.bio}</p>
                {cfg.perfilInsta.link && <p className="ig-link">🔗 {cfg.perfilInsta.link}</p>}
                <div className="ig-prof-btns">
                  <span>Editar perfil</span>
                  <span>Compartilhar perfil</span>
                </div>
                {stories.length > 0 && (
                  <div className="ig-highlights">
                    {stories.slice(0, 6).map((s) => (
                      <button key={s.id} onClick={() => abrir(s)}>
                        <span className="ig-hl">
                          <Media file={s.midias[0]} autoPlay={false} />
                        </span>
                        <small className="ellipsis">{s.titulo || 'Story'}</small>
                      </button>
                    ))}
                  </div>
                )}
                <div className="ig-tabs">
                  <button className={aba === 'grade' ? 'on' : ''} onClick={() => setAba('grade')} aria-label="Grade">
                    <Grid3x3 size={22} />
                  </button>
                  <button className={aba === 'reels' ? 'on' : ''} onClick={() => setAba('reels')} aria-label="Reels">
                    <Clapperboard size={22} />
                  </button>
                </div>
                <div className={`ig-grid ${aba === 'reels' ? 'reels' : ''}`}>
                  {(aba === 'grade' ? grade : reels).map((p) => (
                    <div key={p.id} className="ig-cell" onClick={() => !organizar && abrir(p)}>
                      <Media file={p.formato === 'reels' ? p.capa ?? p.midias[0] : p.midias[0]} autoPlay={false} />
                      {p.formato === 'carrossel' && <Layers size={16} className="ig-cell-icon" />}
                      {p.formato === 'reels' && aba === 'grade' && <Clapperboard size={16} className="ig-cell-icon" />}
                      {organizar && aba === 'grade' && (
                        <div className="ig-order">
                          <button onClick={() => mover(p, -1)} aria-label="Mover para antes">
                            ◀
                          </button>
                          <button onClick={() => mover(p, 1)} aria-label="Mover para depois">
                            ▶
                          </button>
                        </div>
                      )}
                      {!p.midias.length && <span className="ig-cell-txt">{p.titulo || 'Sem arte'}</span>}
                    </div>
                  ))}
                </div>
                {grade.length === 0 && <p className="ig-muted" style={{ padding: 20, textAlign: 'center' }}>Clique em “Testar arte” para subir sua primeira imagem.</p>}
              </div>
            )}

            {tela === 'feed' && (
              <div className="ig-feed">
                <div className="ig-topbar">
                  <b style={{ fontFamily: 'cursive', fontSize: 22 }}>Instagram</b>
                </div>
                {stories.length > 0 && (
                  <div className="ig-highlights">
                    {stories.map((s) => (
                      <button key={s.id} onClick={() => abrir(s)}>
                        <Avatar size={58} ring />
                        <small>{cfg.perfilInsta.usuario}</small>
                      </button>
                    ))}
                  </div>
                )}
                {(post && post.formato !== 'story' && post.formato !== 'reels' ? [post, ...grade.filter((g) => g.id !== post.id && g.formato !== 'reels')] : grade.filter((g) => g.formato !== 'reels')).map((p) => (
                  <FeedPost key={p.id} post={p} />
                ))}
              </div>
            )}

            {tela === 'story' && post && (
              <TelaVertical
                post={post}
                tipo="story"
                seguras={seguras}
                idx={storyIdx}
                total={stories.length}
                onNext={() => (storyIdx < stories.length - 1 ? setAtual(stories[storyIdx + 1].id) : setTela('perfil'))}
                onPrev={() => storyIdx > 0 && setAtual(stories[storyIdx - 1].id)}
              />
            )}
            {tela === 'reels' && post && <TelaVertical post={post} tipo="reels" seguras={seguras} />}
          </div>
          {tela === 'reels' && reels.length > 1 && (
            <div className="row gap-s mt" style={{ justifyContent: 'center' }}>
              {reels.map((r) => (
                <button key={r.id} className={`chip ${r.id === atual ? 'active' : ''}`} onClick={() => setAtual(r.id)}>
                  {r.titulo || 'Reels'}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {novo && <NovaArte onClose={() => setNovo(false)} onCriada={(p) => abrir(p)} />}
      <PostModal post={editar} onClose={() => setEditar(null)} />
      <PerfilModal open={perfil} onClose={() => setPerfil(false)} />
    </>
  );
}

function NovaArte({ onClose, onCriada }: { onClose: () => void; onCriada: (p: Postagem) => void }) {
  const [formato, setFormato] = useState<FormatoPost>('feed');
  const [titulo, setTitulo] = useState('');
  const [legenda, setLegenda] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  const criar = async () => {
    if (!files.length) return toast('Escolha pelo menos um arquivo');
    setBusy(true);
    const midias = await Promise.all(files.map((f) => saveFile(f)));
    const p = addItem('postagens', novaPostagem({ titulo: titulo || files[0].name, formato, proporcao: PROPORCAO_PADRAO[formato], legenda, midias, status: 'design' }));
    setBusy(false);
    onClose();
    onCriada(p);
  };

  return (
    <Modal
      open
      title="Testar arte no simulador"
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={criar} disabled={busy}>
          {busy ? 'Enviando…' : 'Ver no simulador'}
        </button>
      }
    >
      <div className="form">
        <Field label="Formato" full>
          <div className="row gap-s wrap">
            {(Object.keys(FORMATOS) as FormatoPost[]).map((f) => (
              <button key={f} className={`chip ${formato === f ? 'active' : ''}`} onClick={() => setFormato(f)}>
                {FORMATOS[f]}
              </button>
            ))}
          </div>
        </Field>
        <Field label={formato === 'carrossel' ? 'Imagens (selecione várias, na ordem)' : formato === 'story' ? 'Imagens ou vídeos (cada um vira uma tela)' : 'Imagem ou vídeo'} full>
          <input type="file" accept="image/*,video/*" multiple={formato === 'carrossel' || formato === 'story'} onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
        </Field>
        <Field label="Nome (opcional)" full>
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </Field>
        {formato !== 'story' && (
          <Field label="Legenda (opcional)" full>
            <textarea rows={3} value={legenda} onChange={(e) => setLegenda(e.target.value)} />
          </Field>
        )}
      </div>
      <p className="muted small mt">A arte também fica salva em Postagens, com a situação “Em design”.</p>
    </Modal>
  );
}

function PerfilModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cfg = useConfig();
  const p = cfg.perfilInsta;
  const up = (patch: Partial<typeof p>) => setConfig({ perfilInsta: { ...p, ...patch } });
  return (
    <Modal open={open} onClose={onClose} title="Perfil simulado" footer={<button className="btn primary" onClick={onClose}>Pronto</button>}>
      <div className="form">
        <Field label="Foto de perfil" full>
          <div className="row gap-s">
            <Avatar size={56} />
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) up({ foto: await saveFile(f) });
              }}
            />
          </div>
        </Field>
        <Field label="Nome">
          <input value={p.nome} onChange={(e) => up({ nome: e.target.value })} />
        </Field>
        <Field label="Usuário (@)">
          <input value={p.usuario} onChange={(e) => up({ usuario: e.target.value.replace('@', '') })} />
        </Field>
        <Field label="Seguidores">
          <input value={p.seguidores} onChange={(e) => up({ seguidores: e.target.value })} />
        </Field>
        <Field label="Seguindo">
          <input value={p.seguindo} onChange={(e) => up({ seguindo: e.target.value })} />
        </Field>
        <Field label="Bio" full>
          <textarea rows={4} value={p.bio} onChange={(e) => up({ bio: e.target.value })} />
        </Field>
        <Field label="Link" full>
          <input value={p.link} onChange={(e) => up({ link: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

