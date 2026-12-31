import HandymanIcon from '@mui/icons-material/Handyman'
import InventoryIcon from '@mui/icons-material/Inventory2'
import PeopleAltOutlined from '@mui/icons-material/PeopleAltOutlined'
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart'
import Avatar from '@mui/material/Avatar'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardActionArea from '@mui/material/CardActionArea'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { alpha } from '@mui/material/styles'
import type { ReactNode } from 'react'

interface Props {
  onOpenOrders: () => void
  onOpenStock: () => void
  onOpenRepairs: () => void
  onOpenClients: () => void
}

interface SectionCardProps {
  title: string
  text: string
  icon: ReactNode
  color: 'primary' | 'secondary' | 'warning' | 'success'
  onClick: () => void
}

function SectionCard({ title, text, icon, color, onClick }: SectionCardProps) {
  return (
    <Card sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', borderRadius: 3 }}>
      <CardActionArea
        onClick={onClick}
        sx={{
          flexGrow: 1,
          // Область клика — кнопка, а браузер центрирует содержимое кнопки по высоте: карточка с длинным
          // заголовком («Заявки на ремонт техники») поднималась выше соседних. Содержимое прижато к верху.
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          justifyContent: 'flex-start',
          p: { xs: 2.5, md: 3 }
        }}
      >
        <Stack spacing={2.25}>
          <Avatar
            variant="rounded"
            sx={{
              width: 56,
              height: 56,
              color: `${color}.main`,
              bgcolor: (theme) => alpha(theme.palette[color].main, theme.palette.mode === 'light' ? 0.13 : 0.22)
            }}
          >
            {icon}
          </Avatar>
          <Box>
            <Typography variant="h6" component="div">
              {title}
            </Typography>
            <Typography variant="body1" color="text.secondary">
              {text}
            </Typography>
          </Box>
        </Stack>
      </CardActionArea>
    </Card>
  )
}

/** Главный экран — четыре раздела приложения, по карточке на каждый. */
export function SectionCards({ onOpenOrders, onOpenStock, onOpenRepairs, onOpenClients }: Props) {
  return (
    // На широком окне все карточки в один ряд, на узком — две над двумя.
    <Box
      component="nav"
      aria-label="Разделы"
      sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' } }}
    >
      <SectionCard
        title="Заказ запчастей"
        text="Активные заказы и поиск клиента по номеру телефона"
        icon={<ShoppingCartIcon />}
        color="primary"
        onClick={onOpenOrders}
      />
      <SectionCard
        title="Склад запчастей"
        text="Что есть в наличии и в каком количестве"
        icon={<InventoryIcon />}
        color="secondary"
        onClick={onOpenStock}
      />
      <SectionCard
        title="Заявки на ремонт техники"
        text="Техника, неисправность и стоимость ремонта"
        icon={<HandymanIcon />}
        color="warning"
        onClick={onOpenRepairs}
      />
      <SectionCard
        title="Клиенты"
        text="Заказы и заявки клиента в одной карточке"
        icon={<PeopleAltOutlined />}
        color="success"
        onClick={onOpenClients}
      />
    </Box>
  )
}
