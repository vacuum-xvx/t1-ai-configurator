import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';

export function CatalogPage() {
    return <section className="p-8">
        <div className="border border-border rounded-xl p-4">
            <div className='flex items-center'>
                <Tabs defaultValue="all" className="flex flex-col gap-4 m-8">
                    <TabsList>
                        <TabsTrigger
                            value="all"
                            className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                        >
                            Все
                        </TabsTrigger>
                        <TabsTrigger
                            value="models"
                            className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                        >
                            Модели
                        </TabsTrigger>
                        <TabsTrigger
                            value="gpu"
                            className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                        >
                            GPU
                        </TabsTrigger>
                        <TabsTrigger
                            value="config"
                            className="data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-6 py-1"
                        >
                            Конфигурации
                        </TabsTrigger>
                    </TabsList>
                </Tabs>
                <Input />
            </div>
        </div>
        
    </section>
}