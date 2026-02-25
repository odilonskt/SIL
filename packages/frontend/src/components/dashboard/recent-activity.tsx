"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertCircle,
  MessageSquare,
  Star,
  ThumbsUp,
  UserPlus,
} from "lucide-react";

const activities = [
  {
    id: 1,
    user: {
      name: "João Silva",
      email: "joao@email.com",
      avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=João",
    },
    action: "feedback",
    description: "Deu 5 estrelas para 'Smartphone XYZ'",
    time: "2 minutos atrás",
    icon: Star,
    color: "text-yellow-500",
    bgColor: "bg-yellow-50 dark:bg-yellow-900/20",
  },
  {
    id: 2,
    user: {
      name: "Maria Santos",
      email: "maria@email.com",
      avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Maria",
    },
    action: "comment",
    description: "Comentou no feedback sobre 'Notebook Pro'",
    time: "15 minutos atrás",
    icon: MessageSquare,
    color: "text-blue-500",
    bgColor: "bg-blue-50 dark:bg-blue-900/20",
  },
  {
    id: 3,
    user: {
      name: "Pedro Costa",
      email: "pedro@email.com",
      avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Pedro",
    },
    action: "like",
    description: "Curtiu um feedback de produto",
    time: "1 hora atrás",
    icon: ThumbsUp,
    color: "text-green-500",
    bgColor: "bg-green-50 dark:bg-green-900/20",
  },
  {
    id: 4,
    user: {
      name: "Ana Oliveira",
      email: "ana@email.com",
      avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Ana",
    },
    action: "join",
    description: "Novo usuário cadastrado",
    time: "3 horas atrás",
    icon: UserPlus,
    color: "text-purple-500",
    bgColor: "bg-purple-50 dark:bg-purple-900/20",
  },
  {
    id: 5,
    user: {
      name: "Carlos Mendes",
      email: "carlos@email.com",
      avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Carlos",
    },
    action: "report",
    description: "Reportou um feedback inapropriado",
    time: "5 horas atrás",
    icon: AlertCircle,
    color: "text-red-500",
    bgColor: "bg-red-50 dark:bg-red-900/20",
  },
];

export function RecentActivity() {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>Atividade Recente</span>
          <Badge variant="outline" className="text-xs">
            24 horas
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-6">
          {activities.map((activity) => {
            const Icon = activity.icon;
            return (
              <div
                key={activity.id}
                className="flex items-start gap-3 group hover:bg-gray-50 dark:hover:bg-gray-800 p-2 rounded-lg transition-colors"
              >
                <div className="relative">
                  <Avatar className="h-10 w-10">
                    <AvatarImage
                      src={activity.user.avatar}
                      alt={activity.user.name}
                    />
                    <AvatarFallback>
                      {activity.user.name.charAt(0)}
                    </AvatarFallback>
                  </Avatar>
                  <div
                    className={`absolute -bottom-1 -right-1 p-1 rounded-full ${activity.bgColor} border-2 border-white dark:border-gray-900`}
                  >
                    <Icon className={`h-3 w-3 ${activity.color}`} />
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-sm truncate">
                      {activity.user.name}
                    </p>
                    <Badge variant="secondary" className="text-xs capitalize">
                      {activity.action}
                    </Badge>
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                    {activity.description}
                  </p>
                  <p className="text-xs text-gray-500 mt-2">{activity.time}</p>
                </div>
              </div>
            );
          })}
        </div>

        <button className="w-full mt-6 text-center text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 hover:underline">
          Ver todas as atividades
        </button>
      </CardContent>
    </Card>
  );
}
